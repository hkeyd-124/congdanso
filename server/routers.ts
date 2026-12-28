// ── AGENT-OWNED: tRPC API surface ────────────────────────────────────────────
// The chat app's procedures. Thin: zod validates, server/db.ts does the data
// work, _core provides auth + storage. Access levels: publicProcedure (anyone) /
// protectedProcedure (ctx.user set) / adminProcedure.
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import { authProvider, AuthError } from "./_core/supabase-auth-provider";
import { createStudentAccount } from "./services/supabase-auth";
import {
  storageCommit,
  storageDeleteAnonymous,
  storageDeleteOwned,
  storageListByOwner,
  storagePutUrl,
  StorageError,
} from "./_core/storage";
import { putSlideObject, SLIDE_IMAGE_TYPES, SLIDE_MAX_UPLOAD_BYTES } from "./slide-storage";
import { CHAT_THEME_IDS, DEFAULT_CHAT_THEME, PUBLIC_ID_PATTERN, USERNAME_PATTERN } from "../shared/chat";
import * as q from "./db";
import * as social from "./social-db";
import { searchWeb } from "./services/web-search";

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
        password: z.string().min(6).max(100),
        name: z.string().min(1).max(40).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const username = input.email.trim().toLowerCase();
      const displayName = (input.name ?? username).trim();

      // Check the application profile namespace first. A failed Supabase
      // Auth/Database request must never be mislabeled as a duplicate username.
      if (await q.getProfileByUsername(username)) {
        throw new TRPCError({ code: "CONFLICT", message: "Tên đăng nhập này đã có bạn dùng rồi." });
      }

      try {
        const user = await createStudentAccount({
          username,
          password: input.password,
          displayName,
        });
        await authProvider.login(ctx.c, username, input.password);
        return user;
      } catch (error) {
        if (error instanceof AuthError) throw error;

        const status = (error as { status?: number })?.status;
        const detail = error instanceof Error ? error.message : String(error);
        const duplicateIdentity =
          /already registered|already exists|user exists|duplicate key|unique constraint|profiles_username|app_users_email_lower_idx/i.test(detail);

        if ((status === 409 || status === 422) && duplicateIdentity) {
          throw new TRPCError({ code: "CONFLICT", message: "Tên đăng nhập này đã có bạn dùng rồi." });
        }

        // Keep the real failure in Vercel Runtime Logs without returning
        // database/provider internals or secrets to the browser.
        console.error("[auth.signup] account creation failed", {
          status: status ?? null,
          detail: detail.slice(0, 500),
        });
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Chưa thể tạo tài khoản do lỗi hệ thống. Vui lòng thử lại sau.",
        });
      }
    }),

  login: publicProcedure
    .input(z.object({ email: z.string().min(3).max(60), password: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await authProvider.login(ctx.c, input.email, input.password);
      } catch (error) {
        if (error instanceof AuthError) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Sai tên đăng nhập hoặc mật khẩu." });
        }
        throw error;
      }
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    await authProvider.logout(ctx.c);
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
    .input(z.object({ id: z.uuid(), body: z.string().max(5000).default(""), imageKey: z.string().max(500).nullable().optional() }))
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

const FILE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
const FILE_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const filesRouter = router({
  uploadUrl: protectedProcedure
    .input(z.object({
      name: z.string().min(1).max(200),
      contentType: z.enum(FILE_IMAGE_TYPES),
    }))
    .mutation(async ({ ctx, input }) => {
      const key = `${crypto.randomUUID()}-${sanitizeBasename(input.name)}`;
      try {
        const { uploadUrl, publicPath } = await storagePutUrl(key, input.contentType, { ownerId: ctx.user.id });
        return { key, uploadUrl, publicPath };
      } catch (e) {
        if (e instanceof StorageError && e.code === "not_configured") {
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Kho ảnh chưa được cấu hình trên máy chủ." });
        }
        throw e;
      }
    }),

  commit: protectedProcedure
    .input(z.object({ key: z.string().min(1).max(500), name: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      try {
        const record = await storageCommit(input.key, { ownerId: ctx.user.id, name: input.name });
        if (!record.contentType || !(FILE_IMAGE_TYPES as readonly string[]).includes(record.contentType)) {
          await storageDeleteOwned(ctx.user.id, input.key);
          throw new TRPCError({ code: "BAD_REQUEST", message: "Tệp tải lên không phải ảnh PNG/JPEG/GIF/WebP hợp lệ." });
        }
        if (record.size <= 0 || record.size > FILE_MAX_UPLOAD_BYTES) {
          await storageDeleteOwned(ctx.user.id, input.key);
          throw new TRPCError({ code: "BAD_REQUEST", message: "Ảnh phải có dung lượng từ 1 byte đến 10 MB." });
        }
        return record;
      } catch (e) {
        if (e instanceof StorageError && e.code === "not_found") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Ảnh chưa được tải lên." });
        }
        if (e instanceof StorageError && e.code === "forbidden") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Ảnh này không thuộc về em." });
        }
        if (e instanceof StorageError && e.code === "not_configured") {
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Kho ảnh chưa được cấu hình trên máy chủ." });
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

// ── Slideshow (Trình chiếu ảnh) ──────────────────────────────────────────────
//
// Two flows share ONE session, and neither of them has an account:
//   • the projector (host) opens a session and gets a 4-digit `code` to show on
//     screen, plus a `hostToken` it keeps in its own browser;
//   • a phone joins with that code and sends photos.
//
// So every procedure here is a publicProcedure, and the permission check is the
// CAPABILITY the caller holds — the code to join, the hostToken to delete a
// photo or close the session. Nothing is owner-scoped, because there is no
// owner: that is the whole point of a guest being able to send a photo.

const SLIDE_CODE_PATTERN = /^\d{4}$/;
const SLIDE_MAX_IMAGES = 200;

/** Constant-time compare of two secrets that may differ in length. */
function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Resolve a session the caller claims to operate, or refuse. */
async function requireHost(sessionId: string, hostToken: string) {
  const session = await q.getSlideSession(sessionId);
  if (!session || !sameSecret(session.hostToken, hostToken)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Phiên chiếu này không còn mở, hoặc mã điều khiển không đúng.",
    });
  }
  return session;
}

/**
 * Best-effort removal of one stored object.
 *
 * The database row is already gone by the time this runs, so the photo is out
 * of the show either way. An object left behind is visible in the platform's
 * storage panel and can be removed there — never fail the user's action over
 * cleanup.
 */
async function deleteStoredQuietly(key: string): Promise<void> {
  try {
    await storageDeleteAnonymous(key);
  } catch {
    // Intentionally ignored — see above.
  }
}

/**
 * Drop sessions nobody has touched for 12 hours, with their photos.
 *
 * A session is meant to be closed by hand, but a browser tab that is simply
 * shut leaves the row behind forever — and its photos with it. Sweeping on
 * every new session keeps the table (and the 4-digit code space) from filling
 * up with abandoned rooms.
 */
async function sweepStaleSessions(): Promise<void> {
  try {
    const stale = await q.listStaleSlideSessions(12);
    for (const session of stale) {
      await q.deleteSlideSession(session.id);
      for (const key of session.keys) await deleteStoredQuietly(key);
    }
  } catch {
    // Best effort: a failed sweep must never stop a teacher opening a session.
  }
}

const slideshowRouter = router({
  /** Open a session. Returns the code to show, and the host's own secret. */
  open: publicProcedure.mutation(async () => {
    await sweepStaleSessions();
    try {
      const session = await q.createSlideSession();
      return { sessionId: session.id, code: session.code, hostToken: session.hostToken };
    } catch (e) {
      if (e instanceof q.SessionCodeExhaustedError) {
        throw new TRPCError({ code: "CONFLICT", message: e.message });
      }
      throw e;
    }
  }),

  /** Join a session with the 4-digit code shown on the projector. */
  join: publicProcedure
    .input(z.object({ code: z.string().regex(SLIDE_CODE_PATTERN, "Mã gồm đúng 4 chữ số.") }))
    .mutation(async ({ input }) => {
      const session = await q.getSlideSessionByCode(input.code);
      if (!session) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Không tìm thấy phiên chiếu nào có mã này.",
        });
      }
      return { sessionId: session.id, code: session.code };
    }),

  /** Everything on screen right now. Both flows poll this. */
  state: publicProcedure
    .input(z.object({ sessionId: z.uuid() }))
    .query(async ({ input }) => {
      const session = await q.getSlideSession(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Phiên chiếu đã đóng." });
      }
      const images = await q.listSlideImages(session.id, SLIDE_MAX_IMAGES);
      return { code: session.code, images };
    }),

  /**
   * Start an upload. The browser cannot PUT to the bucket itself (the bucket
   * answers no CORS preflight), so the photo travels through the server in
   * small base64 parts: begin → uploadChunk × N → finish.
   */
  beginUpload: publicProcedure
    .input(
      z.object({
        sessionId: z.uuid(),
        name: z.string().min(1).max(200),
        contentType: z.string().min(1).max(100),
        size: z.number().int().min(1).max(SLIDE_MAX_UPLOAD_BYTES),
        partCount: z.number().int().min(1).max(1000),
      }),
    )
    .mutation(async ({ input }) => {
      const session = await q.getSlideSession(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Phiên chiếu đã đóng." });
      }
      if (!(SLIDE_IMAGE_TYPES as readonly string[]).includes(input.contentType)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Chỉ gửi được ảnh PNG, JPEG, GIF, WebP hoặc AVIF.",
        });
      }
      const existing = await q.listSlideImages(session.id, SLIDE_MAX_IMAGES);
      if (existing.length >= SLIDE_MAX_IMAGES) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Phiên chiếu đã đủ ${SLIDE_MAX_IMAGES} ảnh.`,
        });
      }
      const upload = await q.createSlideUpload({
        sessionId: session.id,
        name: input.name,
        contentType: input.contentType,
        size: input.size,
        partCount: input.partCount,
      });
      return { uploadId: upload.id };
    }),

  /** One base64 part of an upload in flight. */
  uploadChunk: publicProcedure
    .input(
      z.object({
        sessionId: z.uuid(),
        uploadId: z.uuid(),
        idx: z.number().int().min(0).max(999),
        data: z.string().min(1).max(4_000_000),
      }),
    )
    .mutation(async ({ input }) => {
      const upload = await q.getSlideUpload(input.sessionId, input.uploadId);
      if (!upload) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Lần tải ảnh này đã hết hạn." });
      }
      if (input.idx >= upload.partCount) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Phần ảnh không hợp lệ." });
      }
      await q.putSlideUploadChunk(upload.id, input.idx, input.data);
      return { ok: true };
    }),

  /** Assemble the parts, PUT the bytes to storage from the server, and record it. */
  finishUpload: publicProcedure
    .input(z.object({ sessionId: z.uuid(), uploadId: z.uuid() }))
    .mutation(async ({ input }) => {
      const session = await q.getSlideSession(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Phiên chiếu đã đóng." });
      }
      const upload = await q.getSlideUpload(session.id, input.uploadId);
      if (!upload) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Lần tải ảnh này đã hết hạn." });
      }
      const chunks = await q.takeSlideUploadChunks(upload.id);
      if (!chunks || chunks.length !== upload.partCount) {
        throw new TRPCError({ code: "CONFLICT", message: "Ảnh chưa tải lên đủ, em thử lại nhé." });
      }
      const bytes = Buffer.concat(chunks.map((c) => Buffer.from(c, "base64")));
      if (bytes.length === 0 || bytes.length > SLIDE_MAX_UPLOAD_BYTES) {
        await q.deleteSlideUpload(upload.id);
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ảnh quá lớn hoặc rỗng." });
      }
      const relKey = `${crypto.randomUUID()}-${sanitizeBasename(upload.name)}`;
      let record;
      try {
        record = await putSlideObject(relKey, upload.contentType, bytes);
      } catch (e) {
        await q.deleteSlideUpload(upload.id);
        if (e instanceof StorageError && e.code === "not_configured") {
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Kho ảnh chưa được cấu hình trên máy chủ." });
        }
        if (e instanceof StorageError && e.code === "not_found") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy ảnh trong kho lưu trữ." });
        }
        if (e instanceof StorageError && e.code === "forbidden") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Không có quyền truy cập ảnh này." });
        }
        if (e instanceof StorageError) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Kho ảnh gặp lỗi khi tải ảnh lên. Vui lòng thử lại." });
        }
        throw e;
      }
      const image = await q.addSlideImage({
        sessionId: session.id,
        key: record.key,
        name: upload.name,
        size: record.size,
        contentType: record.contentType,
      });
      await q.touchSlideSession(session.id);
      await q.deleteSlideUpload(upload.id);
      return image;
    }),

  /** Take one photo off the screen. Host only. */
  removeImage: publicProcedure
    .input(
      z.object({
        sessionId: z.uuid(),
        hostToken: z.string().min(1).max(200),
        imageId: z.uuid(),
      }),
    )
    .mutation(async ({ input }) => {
      const session = await requireHost(input.sessionId, input.hostToken);
      const image = await q.getSlideImage(session.id, input.imageId);
      if (!image) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Ảnh này không còn trong phiên chiếu." });
      }
      await q.deleteSlideImage(session.id, input.imageId);
      await deleteStoredQuietly(image.key);
      return { ok: true };
    }),

  /**
   * Close the session and erase everything it holds — every photo, every row.
   * Host only, and irreversible: the code stops working immediately.
   */
  close: publicProcedure
    .input(z.object({ sessionId: z.uuid(), hostToken: z.string().min(1).max(200) }))
    .mutation(async ({ input }) => {
      const session = await requireHost(input.sessionId, input.hostToken);
      const images = await q.listSlideImages(session.id, SLIDE_MAX_IMAGES);
      // Rows first (cascade removes the image rows), then the objects.
      await q.deleteSlideSession(session.id);
      for (const image of images) await deleteStoredQuietly(image.key);
      return { ok: true, removed: images.length };
    }),
});

// ── Bảng tin (mạng xã hội) ───────────────────────────────────────────────────
// Dùng chung tài khoản + hồ sơ với Nhắn tin: mọi procedure là protectedProcedure
// và mọi thao tác ghi đều lọc theo ctx.user.id.

const reactionKindSchema = z.enum(social.REACTION_KINDS);

const socialRouter = router({
  feed: protectedProcedure
    .input(z.object({
      limit: z.number().int().min(1).max(50).default(20),
      before: z.date().optional(),
      sort: z.enum(["newest", "engagement", "comments", "shares"]).default("newest"),
    }))
    .query(({ ctx, input }) => social.listFeed(ctx.user.id, input.limit, input.before, input.sort)),

  myPosts: protectedProcedure.query(({ ctx }) => social.listPostsByAuthor(ctx.user.id)),

  createPost: protectedProcedure
    .input(z.object({ body: z.string().max(2000).default(""), imageKey: z.string().max(500).nullable().optional() }))
    .mutation(async ({ ctx, input }) => {
      const body = input.body.trim();
      if (!body && !input.imageKey) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Bài đăng trống — em viết gì đó hoặc thêm ảnh nhé." });
      }
      return social.createPost({ authorId: ctx.user.id, body, imageKey: input.imageKey ?? null });
    }),

  deletePost: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const ok = await social.deletePost(input.id, ctx.user.id);
      if (!ok) throw new TRPCError({ code: "FORBIDDEN", message: "Em chỉ xoá được bài của mình." });
      return { ok: true };
    }),

  share: protectedProcedure
    .input(z.object({ postId: z.uuid(), body: z.string().max(2000).default("") }))
    .mutation(async ({ ctx, input }) => {
      const res = await social.sharePost({ userId: ctx.user.id, postId: input.postId, body: input.body.trim() });
      if (!res) throw new TRPCError({ code: "NOT_FOUND", message: "Bài này không còn nữa." });
      return res;
    }),

  react: protectedProcedure
    .input(z.object({ postId: z.uuid(), kind: reactionKindSchema.nullable() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await social.setReaction({ userId: ctx.user.id, postId: input.postId, kind: input.kind });
      } catch (e) {
        if (e instanceof Error && e.message === "NOT_FOUND") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Bài này không còn nữa." });
        }
        throw e;
      }
    }),

  comments: protectedProcedure
    .input(z.object({ postId: z.uuid() }))
    .query(({ input }) => social.listComments(input.postId)),

  addComment: protectedProcedure
    .input(z.object({ postId: z.uuid(), body: z.string().min(1).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      const row = await social.addComment({ userId: ctx.user.id, postId: input.postId, body: input.body.trim() });
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Bài này không còn nữa." });
      return row;
    }),

  deleteComment: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const ok = await social.deleteComment(input.id, ctx.user.id);
      if (!ok) throw new TRPCError({ code: "FORBIDDEN", message: "Em chỉ xoá được bình luận của mình." });
      return { ok: true };
    }),

  notifications: protectedProcedure.query(({ ctx }) => social.listNotifications(ctx.user.id)),

  unreadNotifications: protectedProcedure.query(({ ctx }) => social.countUnreadNotifications(ctx.user.id)),

  markNotificationsRead: protectedProcedure.mutation(async ({ ctx }) => {
    await social.markNotificationsRead(ctx.user.id);
    return { ok: true };
  }),
});

// ── Web search for the "Tôn trọng bản quyền" app ────────────────────────────
// Thẻ 3's search box asks this for the first few WEB results for a student's
// keyword; the browser fetches the Wikipedia article itself. Public: the app
// needs no login, and the procedure only relays public search results.
const searchRouter = router({
  web: publicProcedure
    .input(z.object({ q: z.string().min(1).max(120) }))
    .query(async ({ input }) => {
      const results = await searchWeb(input.q, 3);
      return { results };
    }),
});

export const appRouter = router({
  auth: authRouter,
  profile: profileRouter,
  contacts: contactsRouter,
  chat: chatRouter,
  files: filesRouter,
  slideshow: slideshowRouter,
  social: socialRouter,
  search: searchRouter,
});

export type AppRouter = typeof appRouter;
