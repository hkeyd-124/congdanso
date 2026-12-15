// ── AGENT-OWNED: tRPC API surface ────────────────────────────────────────────
// The chat app's procedures. Thin: zod validates, server/db.ts does the data
// work, _core provides auth + storage. Access levels: publicProcedure (anyone) /
// protectedProcedure (ctx.user set) / adminProcedure.
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import { authProvider, registerLocalUser, AuthError, EmailTakenError } from "./_core/auth";
import { storageCommit, storageDeleteOwned, storageListByOwner, storagePutUrl, StorageError } from "./_core/storage";
import { CHAT_THEME_IDS, DEFAULT_CHAT_THEME, PUBLIC_ID_PATTERN, USERNAME_PATTERN, usernameToEmail } from "../shared/chat";
import * as q from "./db";

// ── Auth ─────────────────────────────────────────────────────────────────────
//
// The app asks students to sign up with a LOGIN NAME, not an email — and there
// is no email verification. The platform's `users` table keys on email, so the
// login name becomes a synthetic address `<name>@hocsinh.local`; the UNIQUE
// index on users.email (plus profiles.username) is what blocks a duplicate
// login name. The tRPC input field is still called `email` because the shared
// frontend auth hook (`_core/useAuth`) passes `{ email, password, name }` — its
// VALUE is the login name.

const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  signup: publicProcedure
    .input(
      z.object({
        email: z
          .string()
          .min(3)
          .max(20)
          .regex(USERNAME_PATTERN, "Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang (3–20 ký tự)."),
        password: z.string().min(8).max(100),
        name: z.string().min(1).max(40).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const username = input.email.trim().toLowerCase();
      const displayName = (input.name ?? username).trim();

      // Give a clean message for a taken login name before hitting the users
      // table, so the student hears "already in use" rather than a 500.
      if (await q.getProfileByUsername(username)) {
        throw new TRPCError({ code: "CONFLICT", message: "Tên đăng nhập này đã có bạn dùng rồi." });
      }

      let user;
      try {
        user = await registerLocalUser(usernameToEmail(username), input.password, displayName);
      } catch (e) {
        if (e instanceof EmailTakenError) {
          throw new TRPCError({ code: "CONFLICT", message: "Tên đăng nhập này đã có bạn dùng rồi." });
        }
        throw e;
      }

      try {
        await q.createProfile({ userId: user.id, username, displayName });
      } catch (e) {
        if (e instanceof q.UsernameTakenError) {
          throw new TRPCError({ code: "CONFLICT", message: e.message });
        }
        throw e;
      }

      await authProvider().login(ctx.c, usernameToEmail(username), input.password);
      return user;
    }),

  login: publicProcedure
    .input(z.object({ email: z.string().min(3).max(60), password: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const raw = input.email.trim().toLowerCase();
      const email = raw.includes("@") ? raw : usernameToEmail(raw);
      try {
        return await authProvider().login(ctx.c, email, input.password);
      } catch (e) {
        if (e instanceof AuthError) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sai tên đăng nhập hoặc mật khẩu." });
        throw e;
      }
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    await authProvider().logout(ctx.c);
    return { ok: true };
  }),
});

// ── Profile ──────────────────────────────────────────────────────────────────

const themeSchema = z.enum(CHAT_THEME_IDS).catch(DEFAULT_CHAT_THEME);

const profileRouter = router({
  /** The signed-in student's chat card, or null until they sign up. */
  me: protectedProcedure.query(({ ctx }) => q.getProfile(ctx.user.id)),

  update: protectedProcedure
    .input(z.object({ displayName: z.string().min(1).max(40).optional(), avatarKey: z.string().max(500).nullable().optional(), theme: themeSchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      return q.updateProfile(ctx.user.id, input);
    }),

  byPublicId: protectedProcedure
    .input(z.object({ publicId: z.string().regex(PUBLIC_ID_PATTERN, "Mã phải gồm đúng 5 chữ số.") }))
    .query(async ({ ctx, input }) => {
      const found = await q.getProfileByPublicId(input.publicId);
      if (!found) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy bạn nào có mã này." });
      if (found.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Đây chính là mã của em mà." });
      return found;
    }),

  search: protectedProcedure
    .input(z.object({ query: z.string().min(1).max(60), limit: z.number().int().min(1).max(50).default(30) }))
    .query(({ ctx, input }) => q.searchProfiles(ctx.user.id, input.query.trim(), input.limit)),

  discover: protectedProcedure
    .input(z.object({ limit: z.number().int().min(1).max(50).default(30) }))
    .query(({ ctx, input }) => q.listAllProfiles(ctx.user.id, input.limit)),
});

// ── Contacts ─────────────────────────────────────────────────────────────────

const contactsRouter = router({
  list: protectedProcedure.query(({ ctx }) => q.listContacts(ctx.user.id)),

  add: protectedProcedure
    .input(z.object({ contactUserId: z.uuid() }))
    .mutation(({ ctx, input }) => q.addContact(ctx.user.id, input.contactUserId)),

  remove: protectedProcedure
    .input(z.object({ contactUserId: z.uuid() }))
    .mutation(({ ctx, input }) => q.removeContact(ctx.user.id, input.contactUserId)),
});

// ── Chat ─────────────────────────────────────────────────────────────────────

const chatRouter = router({
  list: protectedProcedure.query(({ ctx }) => q.listConversations(ctx.user.id)),

  get: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const conv = await q.getConversation(input.id, ctx.user.id);
      if (!conv) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy cuộc trò chuyện." });
      return conv;
    }),

  openDm: protectedProcedure
    .input(z.object({ userId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      if (input.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Em không thể nhắn với chính mình." });
      const other = await q.getProfile(input.userId);
      if (!other) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy bạn này." });
      return { conversationId: await q.openDirectConversation(ctx.user.id, input.userId) };
    }),

  createGroup: protectedProcedure
    .input(z.object({ title: z.string().min(1).max(60), memberIds: z.array(z.uuid()).max(100) }))
    .mutation(({ ctx, input }) =>
      q.createGroupConversation(ctx.user.id, input.title.trim(), input.memberIds),
    ),

  messages: protectedProcedure
    .input(z.object({ id: z.uuid(), limit: z.number().int().min(1).max(200).default(50), before: z.date().optional() }))
    .query(async ({ ctx, input }) => {
      if (!(await q.isMember(input.id, ctx.user.id))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Em không ở trong cuộc trò chuyện này." });
      }
      return q.listMessages(input.id, { limit: input.limit, before: input.before });
    }),

  send: protectedProcedure
    .input(z.object({ id: z.uuid(), body: z.string().min(1).max(5000), imageKey: z.string().max(500).nullable().optional() }))
    .mutation(async ({ ctx, input }) => {
      if (!(await q.isMember(input.id, ctx.user.id))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Em không ở trong cuộc trò chuyện này." });
      }
      const body = input.body.trim();
      if (!body && !input.imageKey) throw new TRPCError({ code: "BAD_REQUEST", message: "Tin nhắn trống." });
      return q.sendMessage({ conversationId: input.id, senderId: ctx.user.id, body, imageKey: input.imageKey ?? null });
    }),

  deleteMessage: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const ok = await q.deleteMessage(input.id, ctx.user.id);
      if (!ok) throw new TRPCError({ code: "FORBIDDEN", message: "Em chỉ xoá được tin nhắn của mình." });
      return { ok: true };
    }),

  markRead: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      if (!(await q.isMember(input.id, ctx.user.id))) return { ok: true };
      await q.markRead(input.id, ctx.user.id);
      return { ok: true };
    }),

  unread: protectedProcedure.query(({ ctx }) => q.countUnread(ctx.user.id)),

  addMembers: protectedProcedure
    .input(
      z.object({
        id: z.uuid(),
        userIds: z.array(z.uuid()).max(100).default([]),
        publicIds: z.array(z.string().regex(PUBLIC_ID_PATTERN)).max(100).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const conv = await q.getConversation(input.id, ctx.user.id);
      if (!conv) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy cuộc trò chuyện." });
      if (conv.kind !== "group") throw new TRPCError({ code: "BAD_REQUEST", message: "Chỉ nhóm mới thêm được thành viên." });
      // A 5-digit ID is enough to add someone — no friendship needed.
      const resolved: string[] = [...input.userIds];
      for (const pid of input.publicIds) {
        const found = await q.getProfileByPublicId(pid);
        if (found) resolved.push(found.userId);
      }
      if (resolved.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy bạn nào có ID này." });
      }
      await q.addMembers(input.id, resolved);
      return { ok: true, added: resolved.length };
    }),

  setTheme: protectedProcedure
    .input(z.object({ id: z.uuid(), theme: themeSchema }))
    .mutation(async ({ ctx, input }) => {
      if (!(await q.isMember(input.id, ctx.user.id))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Em không ở trong cuộc trò chuyện này." });
      }
      await q.setConversationTheme(input.id, input.theme);
      return { ok: true };
    }),

  rename: protectedProcedure
    .input(z.object({ id: z.uuid(), title: z.string().min(1).max(60) }))
    .mutation(async ({ ctx, input }) => {
      const conv = await q.getConversation(input.id, ctx.user.id);
      if (!conv) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy cuộc trò chuyện." });
      if (conv.kind !== "group") throw new TRPCError({ code: "BAD_REQUEST", message: "Chỉ nhóm mới đổi được tên." });
      await q.renameGroup(input.id, input.title.trim());
      return { ok: true };
    }),
});

// ── Files (avatars + message images) ─────────────────────────────────────────
// Same three-step protocol as the template example: uploadUrl → browser PUT →
// commit. The client then stores the returned key (avatarKey / message imageKey)
// and serves the bytes from /app-storage/<key>.

export function sanitizeBasename(name: string): string {
  const last = name.split(/[/\\]/).pop() ?? "";
  const dot = last.lastIndexOf(".");
  const rawStem = dot > 0 ? last.slice(0, dot) : last;
  const rawExt = dot > 0 ? last.slice(dot + 1) : "";
  const stem = rawStem.replace(/[^A-Za-z0-9._-]/g, "").replace(/^\.+/, "") || "upload";
  const ext = rawExt.replace(/[^A-Za-z0-9]/g, "").slice(0, 10);
  return ext ? `${stem}.${ext}` : stem;
}

const filesRouter = router({
  uploadUrl: protectedProcedure
    .input(z.object({ name: z.string().min(1).max(200), contentType: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const key = `${crypto.randomUUID()}-${sanitizeBasename(input.name)}`;
      try {
        const { uploadUrl, publicPath } = await storagePutUrl(key, input.contentType, { ownerId: ctx.user.id });
        return { key, uploadUrl, publicPath };
      } catch (e) {
        if (e instanceof StorageError && e.code === "failed") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ảnh này không được hỗ trợ — hãy dùng ảnh PNG/JPEG/GIF/WebP.",
          });
        }
        throw e;
      }
    }),

  commit: protectedProcedure
    .input(z.object({ key: z.string().min(1).max(500), name: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await storageCommit(input.key, { ownerId: ctx.user.id, name: input.name });
      } catch (e) {
        if (e instanceof StorageError && e.code === "not_found") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Ảnh chưa được tải lên." });
        }
        if (e instanceof StorageError && e.code === "forbidden") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Ảnh này không thuộc về em." });
        }
        throw e;
      }
    }),

  list: protectedProcedure.query(({ ctx }) => storageListByOwner(ctx.user.id)),

  remove: protectedProcedure
    .input(z.object({ key: z.string().min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await storageDeleteOwned(ctx.user.id, input.key);
      } catch (e) {
        if (e instanceof StorageError && e.code === "forbidden") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Không xoá được ảnh này." });
        }
        throw e;
      }
    }),
});

export const appRouter = router({
  auth: authRouter,
  profile: profileRouter,
  contacts: contactsRouter,
  chat: chatRouter,
  files: filesRouter,
});

export type AppRouter = typeof appRouter;
