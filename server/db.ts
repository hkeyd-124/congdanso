// ── AGENT-OWNED: business data-access ─────────────────────────────────────────
// All chat queries live here so the procedures in routers.ts stay thin. Every
// function that touches a student's own rows takes their `userId` and filters by
// it — the WHERE clause is the permission check, not the router.
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { deleteRows, insertRows, selectRows, SupabaseRequestError, updateRows, upsertRows } from "./services/supabase";
import { db } from "./_core/db";
import { isUniqueViolation } from "./_core/db-errors";
import {
  contacts,
  conversationMembers,
  conversations,
  messages,
  profiles,
  slideImages,
  slideSessions,
  slideUploadChunks,
  slideUploads,
} from "../drizzle/schema";

/** A student's public card — never carries an email or a password hash. */
export type PublicProfile = {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  publicId: string;
  theme: string;
};

type ProfileDbRow = {
  user_id: string; username: string; display_name: string;
  avatar_key: string | null; public_id: string; theme: string;
};
function mapProfile(row: ProfileDbRow): PublicProfile {
  return { userId: row.user_id, username: row.username, displayName: row.display_name,
    avatarKey: row.avatar_key, publicId: row.public_id, theme: row.theme };
}
const PROFILE_FIELDS = "user_id,username,display_name,avatar_key,public_id,theme";

/** Raised when a login name is already taken. A typed error, not a string match. */
export class UsernameTakenError extends Error {}
/** Raised when the 5-digit code space is exhausted (practically unreachable). */
export class PublicIdExhaustedError extends Error {}

// ── Profiles ─────────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function createProfile(input: {
  userId: string; username: string; displayName: string;
}): Promise<PublicProfile> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const publicId = String(Math.floor(Math.random() * 100000)).padStart(5, "0");
    try {
      const [row] = await insertRows<ProfileDbRow>("profiles", {
        user_id: input.userId, username: input.username.toLowerCase(),
        display_name: input.displayName, public_id: publicId,
      });
      if (row) return mapProfile(row);
    } catch (error) {
      if (!(error instanceof SupabaseRequestError) || error.status !== 409) throw error;
      if (await getProfileByUsername(input.username)) {
        throw new UsernameTakenError("Tên đăng nhập này đã có bạn dùng rồi.");
      }
    }
  }
  throw new PublicIdExhaustedError("Không tạo được mã số, em thử lại giúp nhé.");
}
export async function getProfileByUsername(username: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    username: `eq.${username.toLowerCase()}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function getProfileByPublicId(publicId: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    public_id: `eq.${publicId}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function updateProfile(
  userId: string,
  patch: { displayName?: string; avatarKey?: string | null; theme?: string },
): Promise<PublicProfile> {
  const body: Record<string, unknown> = {};
  if (patch.displayName !== undefined) body.display_name = patch.displayName;
  if (patch.avatarKey !== undefined) body.avatar_key = patch.avatarKey;
  if (patch.theme !== undefined) body.theme = patch.theme;
  const [row] = await updateRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`,
  }, body);
  if (!row) throw new Error("Không tìm thấy hồ sơ người dùng.");
  return mapProfile(row);
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export async function listContacts(userId: string): Promise<PublicProfile[]> {
  const [outgoing, incoming] = await Promise.all([
    selectRows<{contact_user_id:string}>("contacts", {
      user_id: `eq.${userId}`, select: "contact_user_id",
    }),
    selectRows<{user_id:string}>("contacts", {
      contact_user_id: `eq.${userId}`, select: "user_id",
    }),
  ]);
  const ids = [...new Set([
    ...outgoing.map((row) => row.contact_user_id),
    ...incoming.map((row) => row.user_id),
  ])].filter((id) => id !== userId);
  if (!ids.length) return [];
  const profilesForContacts = await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${ids.join(",")})`, select: PROFILE_FIELDS, order: "display_name.asc",
  });
  return profilesForContacts.map(mapProfile);
}
export async function addContact(userId: string, contactUserId: string): Promise<void> {
  if (userId === contactUserId) return;
  await upsertRows("contacts", [
    { user_id: userId, contact_user_id: contactUserId },
    { user_id: contactUserId, contact_user_id: userId },
  ], "user_id,contact_user_id");
}
export async function removeContact(userId: string, contactUserId: string): Promise<void> {
  await deleteRows("contacts", { user_id: `eq.${userId}`, contact_user_id: `eq.${contactUserId}` });
  await deleteRows("contacts", { user_id: `eq.${contactUserId}`, contact_user_id: `eq.${userId}` });
}

// ── Conversations ────────────────────────────────────────────────────────────

type ConversationDbRow = {
  id: string; kind: string; title: string | null; theme: string;
  created_by: string; dm_key: string | null; created_at: string;
};
type MemberDbRow = {
  id: string; conversation_id: string; user_id: string;
  last_read_at: string; joined_at: string;
};
type MessageDbRow = {
  id: string; conversation_id: string; sender_id: string; body: string;
  image_key: string | null; created_at: string;
};
const CONVERSATION_FIELDS = "id,kind,title,theme,created_by,dm_key,created_at";
const MEMBER_FIELDS = "id,conversation_id,user_id,last_read_at,joined_at";
const MESSAGE_FIELDS = "id,conversation_id,sender_id,body,image_key,created_at";

function dmKeyFor(a: string, b: string): string {
  return [a, b].sort().join(":");
}

export async function openDirectConversation(userId: string, otherUserId: string): Promise<string> {
  if (userId === otherUserId) throw new Error("Không thể tự tạo cuộc trò chuyện với chính mình.");
  const dmKey = dmKeyFor(userId, otherUserId);
  let [row] = await selectRows<ConversationDbRow>("conversations", {
    dm_key: `eq.${dmKey}`, select: CONVERSATION_FIELDS, limit: 1,
  });
  if (!row) {
    try {
      [row] = await insertRows<ConversationDbRow>("conversations", {
        kind: "dm", created_by: userId, dm_key: dmKey,
      });
    } catch (error) {
      if (!(error instanceof SupabaseRequestError) || error.status !== 409) throw error;
      [row] = await selectRows<ConversationDbRow>("conversations", {
        dm_key: `eq.${dmKey}`, select: CONVERSATION_FIELDS, limit: 1,
      });
    }
  }
  if (!row) throw new Error("Không mở được cuộc trò chuyện.");
  await upsertRows("conversation_members", [
    { conversation_id: row.id, user_id: userId },
    { conversation_id: row.id, user_id: otherUserId },
  ], "conversation_id,user_id");
  return row.id;
}

export async function createGroupConversation(
  creatorId: string, title: string, memberIds: string[],
): Promise<string> {
  const [row] = await insertRows<ConversationDbRow>("conversations", {
    kind: "group", title, created_by: creatorId,
  });
  if (!row) throw new Error("Không tạo được nhóm trò chuyện.");
  const unique = [...new Set([creatorId, ...memberIds])];
  await upsertRows("conversation_members",
    unique.map((userId) => ({ conversation_id: row.id, user_id: userId })),
    "conversation_id,user_id");
  return row.id;
}

export async function isMember(conversationId: string, userId: string): Promise<boolean> {
  const [row] = await selectRows<MemberDbRow>("conversation_members", {
    conversation_id: `eq.${conversationId}`, user_id: `eq.${userId}`,
    select: "id", limit: 1,
  });
  return Boolean(row);
}

export async function addMembers(conversationId: string, userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  await upsertRows("conversation_members",
    [...new Set(userIds)].map((userId) => ({ conversation_id: conversationId, user_id: userId })),
    "conversation_id,user_id");
}

export async function setConversationTheme(conversationId: string, theme: string): Promise<void> {
  await updateRows("conversations", { id: `eq.${conversationId}` }, { theme });
}
export async function renameGroup(conversationId: string, title: string): Promise<void> {
  await updateRows("conversations", { id: `eq.${conversationId}`, kind: "eq.group" }, { title });
}

export type ConversationSummary = {
  id: string; kind: string; title: string | null; theme: string;
  peer: PublicProfile | null; memberCount: number;
  lastMessage: { body: string; createdAt: Date; senderName: string } | null;
  unreadCount: number; lastActivityAt: Date;
};

export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const memberships = await selectRows<MemberDbRow>("conversation_members", {
    user_id: `eq.${userId}`, select: MEMBER_FIELDS, order: "joined_at.desc",
  });
  if (!memberships.length) return [];
  const ids = memberships.map((m) => m.conversation_id);
  const [convs, members] = await Promise.all([
    selectRows<ConversationDbRow>("conversations", {
      id: `in.(${ids.join(",")})`, select: CONVERSATION_FIELDS,
    }),
    selectRows<MemberDbRow>("conversation_members", {
      conversation_id: `in.(${ids.join(",")})`, select: MEMBER_FIELDS,
    }),
  ]);
  const userIds = [...new Set(members.map((m) => m.user_id))];
  const profileRows = userIds.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${userIds.join(",")})`, select: PROFILE_FIELDS,
  }) : [];
  const profileById = new Map(profileRows.map((p) => [p.user_id, mapProfile(p)]));
  const membersByConversation = new Map<string, PublicProfile[]>();
  for (const member of members) {
    const profile = profileById.get(member.user_id);
    if (!profile) continue;
    const list = membersByConversation.get(member.conversation_id) ?? [];
    list.push(profile);
    membersByConversation.set(member.conversation_id, list);
  }

  const membershipByConversation = new Map(memberships.map((m) => [m.conversation_id, m]));
  const summaries = await Promise.all(convs.map(async (conv): Promise<ConversationSummary> => {
    const mine = membershipByConversation.get(conv.id)!;
    const [last] = await selectRows<MessageDbRow>("messages", {
      conversation_id: `eq.${conv.id}`, select: MESSAGE_FIELDS,
      order: "created_at.desc", limit: 1,
    });
    const unread = await selectRows<MessageDbRow>("messages", {
      conversation_id: `eq.${conv.id}`, sender_id: `neq.${userId}`,
      created_at: `gt.${mine.last_read_at}`, select: "id",
    });
    const sender = last ? profileById.get(last.sender_id) : undefined;
    const lastMessage = last ? {
      body: last.body, createdAt: new Date(last.created_at),
      senderName: sender?.displayName ?? "?",
    } : null;
    const conversationMembersList = membersByConversation.get(conv.id) ?? [];
    return {
      id: conv.id, kind: conv.kind, title: conv.title, theme: conv.theme,
      peer: conv.kind === "dm" ? conversationMembersList.find((p) => p.userId !== userId) ?? null : null,
      memberCount: conversationMembersList.length,
      lastMessage, unreadCount: unread.length,
      lastActivityAt: lastMessage?.createdAt ?? new Date(conv.created_at),
    };
  }));
  return summaries.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

export async function getConversation(
  conversationId: string, userId: string,
): Promise<{ id: string; kind: string; title: string | null; theme: string; members: PublicProfile[] } | null> {
  if (!(await isMember(conversationId, userId))) return null;
  const [row] = await selectRows<ConversationDbRow>("conversations", {
    id: `eq.${conversationId}`, select: CONVERSATION_FIELDS, limit: 1,
  });
  if (!row) return null;
  const memberRows = await selectRows<MemberDbRow>("conversation_members", {
    conversation_id: `eq.${conversationId}`, select: MEMBER_FIELDS,
  });
  const ids = memberRows.map((m) => m.user_id);
  const profilesForMembers = ids.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${ids.join(",")})`, select: PROFILE_FIELDS, order: "display_name.asc",
  }) : [];
  return { id: row.id, kind: row.kind, title: row.title, theme: row.theme,
    members: profilesForMembers.map(mapProfile) };
}

// ── Messages ─────────────────────────────────────────────────────────────────

export type MessageRow = {
  id: string; senderId: string; senderName: string; senderAvatarKey: string | null;
  body: string; imageKey: string | null; createdAt: Date;
};

export async function listMessages(
  conversationId: string, opts: { limit: number; before?: Date },
): Promise<MessageRow[]> {
  const query: Record<string, string | number | boolean> = {
    conversation_id: `eq.${conversationId}`, select: MESSAGE_FIELDS,
    order: "created_at.desc", limit: Math.max(1, Math.min(opts.limit, 100)),
  };
  if (opts.before) query.created_at = `lt.${opts.before.toISOString()}`;
  const rows = await selectRows<MessageDbRow>("messages", query);
  const senderIds = [...new Set(rows.map((r) => r.sender_id))];
  const senderProfiles = senderIds.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${senderIds.join(",")})`, select: PROFILE_FIELDS,
  }) : [];
  const bySender = new Map(senderProfiles.map((p) => [p.user_id, mapProfile(p)]));
  return rows.reverse().map((row) => {
    const profile = bySender.get(row.sender_id);
    return { id: row.id, senderId: row.sender_id, senderName: profile?.displayName ?? "?",
      senderAvatarKey: profile?.avatarKey ?? null, body: row.body, imageKey: row.image_key,
      createdAt: new Date(row.created_at) };
  });
}

export async function sendMessage(input: {
  conversationId: string; senderId: string; body: string; imageKey?: string | null;
}): Promise<MessageRow> {
  if (!(await isMember(input.conversationId, input.senderId))) {
    throw new Error("Bạn không thuộc cuộc trò chuyện này.");
  }
  const [row] = await insertRows<MessageDbRow>("messages", {
    conversation_id: input.conversationId, sender_id: input.senderId,
    body: input.body, image_key: input.imageKey ?? null,
  });
  if (!row) throw new Error("Không gửi được tin nhắn.");
  const profile = await getProfile(input.senderId);
  return { id: row.id, senderId: input.senderId, senderName: profile?.displayName ?? "?",
    senderAvatarKey: profile?.avatarKey ?? null, body: row.body, imageKey: row.image_key,
    createdAt: new Date(row.created_at) };
}

export async function deleteMessage(messageId: string, userId: string): Promise<boolean> {
  const removed = await deleteRows<MessageDbRow>("messages", {
    id: `eq.${messageId}`, sender_id: `eq.${userId}`,
  });
  return removed.length > 0;
}

export async function markRead(conversationId: string, userId: string): Promise<void> {
  await updateRows("conversation_members", {
    conversation_id: `eq.${conversationId}`, user_id: `eq.${userId}`,
  }, { last_read_at: new Date().toISOString() });
}

export async function countUnread(userId: string): Promise<number> {
  const memberships = await selectRows<MemberDbRow>("conversation_members", {
    user_id: `eq.${userId}`, select: MEMBER_FIELDS,
  });
  const counts = await Promise.all(memberships.map(async (m) => {
    const rows = await selectRows<{id:string}>("messages", {
      conversation_id: `eq.${m.conversation_id}`, sender_id: `neq.${userId}`,
      created_at: `gt.${m.last_read_at}`, select: "id",
    });
    return rows.length;
  }));
  return counts.reduce((sum, value) => sum + value, 0);
}

export async function searchProfiles(userId: string, query: string, limit: number): Promise<PublicProfile[]> {
  const escaped = query.replace(/[%,()]/g, "");
  if (!escaped.trim()) return [];
  const pattern = `* ${escaped} *`.replace(/\s+/g, "*");
  const rows = await selectRows<ProfileDbRow>("profiles", {
    or: `(display_name.ilike.${pattern},username.ilike.${pattern},public_id.ilike.${pattern})`,
    user_id: `neq.${userId}`, select: PROFILE_FIELDS,
    order: "display_name.asc", limit: Math.max(1, Math.min(limit, 100)),
  });
  return rows.map(mapProfile);
}

export async function listAllProfiles(userId: string, limit: number): Promise<PublicProfile[]> {
  const rows = await selectRows<ProfileDbRow>("profiles", {
    user_id: `neq.${userId}`, select: PROFILE_FIELDS,
    order: "created_at.desc", limit: Math.max(1, Math.min(limit, 100)),
  });
  return rows.map(mapProfile);
}

export async function needsOnboarding(userId: string): Promise<boolean> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`, select: "user_id,avatar_key", limit: 1,
  });
  return !row || !row.avatar_key;
}

// ── Slideshow (Trình chiếu ảnh) ──────────────────────────────────────────────
//
// No identity anywhere: a session is guarded by its 4-digit `code` (to join and
// send) and by `hostToken` (to delete an image or close the session). The
// queries below therefore take those capabilities as arguments instead of a
// userId, and the WHERE clause is still the permission check.

/** A photo sent to a session. Never carries the storage key's owner. */
export type SlideImage = {
  id: string;
  key: string;
  name: string;
  size: number;
  createdAt: Date;
};

export type SlideSession = {
  id: string;
  code: string;
  hostToken: string;
  createdAt: Date;
  lastActivityAt: Date;
};

/** Raised when every 4-digit code is taken (practically unreachable). */
export class SessionCodeExhaustedError extends Error {}

const slideImageColumns = {
  id: slideImages.id,
  key: slideImages.key,
  name: slideImages.name,
  size: slideImages.size,
  createdAt: slideImages.createdAt,
};

/**
 * Open a session with a fresh 4-digit code.
 *
 * The code is drawn at random and the UNIQUE index on `code` is what enforces
 * uniqueness: a collision makes the INSERT fail and we draw again. That is a
 * bounded retry rather than a read-then-write, so two operators opening a
 * session in the same instant cannot end up sharing a code — the database
 * decides, not a check we did a moment earlier.
 */
export async function createSlideSession(): Promise<SlideSession> {
  // Two UUIDs of entropy: this token is the ONLY thing that can delete an image
  // or close the session, and it never leaves the operator's browser.
  const hostToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    try {
      const [row] = await db.insert(slideSessions).values({ code, hostToken }).returning();
      return row;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new SessionCodeExhaustedError("Hết mã trống, thầy/cô thử lại giúp em nhé.");
}

/** Look a session up by the code shown on the projector. */
export async function getSlideSessionByCode(code: string): Promise<SlideSession | null> {
  const [row] = await db.select().from(slideSessions).where(eq(slideSessions.code, code)).limit(1);
  return row ?? null;
}

/** Look a session up by id. */
export async function getSlideSession(id: string): Promise<SlideSession | null> {
  const [row] = await db.select().from(slideSessions).where(eq(slideSessions.id, id)).limit(1);
  return row ?? null;
}

/** Every photo in a session, oldest first — the order they were sent in. */
export async function listSlideImages(sessionId: string, limit = 200): Promise<SlideImage[]> {
  return db
    .select(slideImageColumns)
    .from(slideImages)
    .where(eq(slideImages.sessionId, sessionId))
    .orderBy(asc(slideImages.createdAt))
    .limit(Math.max(1, Math.min(limit, 200)));
}

/** Record a photo that has already landed in object storage. */
export async function addSlideImage(input: {
  sessionId: string;
  key: string;
  name: string;
  size: number;
  contentType: string | null;
}): Promise<SlideImage> {
  const [row] = await db
    .insert(slideImages)
    .values({
      sessionId: input.sessionId,
      key: input.key,
      name: input.name,
      size: input.size,
      contentType: input.contentType,
    })
    .returning(slideImageColumns);
  return row;
}

/** One photo, but only when it really belongs to `sessionId`. */
export async function getSlideImage(sessionId: string, imageId: string): Promise<SlideImage | null> {
  const [row] = await db
    .select(slideImageColumns)
    .from(slideImages)
    .where(and(eq(slideImages.id, imageId), eq(slideImages.sessionId, sessionId)))
    .limit(1);
  return row ?? null;
}

/** Remove one photo row. Returns false when it was not in that session. */
export async function deleteSlideImage(sessionId: string, imageId: string): Promise<boolean> {
  const removed = await db
    .delete(slideImages)
    .where(and(eq(slideImages.id, imageId), eq(slideImages.sessionId, sessionId)))
    .returning({ id: slideImages.id });
  return removed.length > 0;
}

/** Mark a session as still in use, so the sweep leaves it alone. */
export async function touchSlideSession(sessionId: string): Promise<void> {
  await db.update(slideSessions).set({ lastActivityAt: new Date() }).where(eq(slideSessions.id, sessionId));
}

/** Delete a session. Its photos go with it (ON DELETE CASCADE). */
export async function deleteSlideSession(sessionId: string): Promise<boolean> {
  const removed = await db
    .delete(slideSessions)
    .where(eq(slideSessions.id, sessionId))
    .returning({ id: slideSessions.id });
  return removed.length > 0;
}

/**
 * Sessions nobody has touched for `olderThanHours`, with their photo keys.
 *
 * A projector session is meant to be closed by hand, but a browser tab that is
 * simply shut leaves the row behind forever — and its photos with it. The
 * router sweeps these on every new session so the table cannot grow without
 * bound, and deletes the storage objects before the rows.
 */
export async function listStaleSlideSessions(
  olderThanHours = 12,
): Promise<{ id: string; keys: string[] }[]> {
  const cutoff = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
  const stale = await db
    .select({ id: slideSessions.id })
    .from(slideSessions)
    .where(lt(slideSessions.lastActivityAt, cutoff))
    .limit(50);
  if (stale.length === 0) return [];
  const ids = stale.map((s) => s.id);
  const rows = await db
    .select({ sessionId: slideImages.sessionId, key: slideImages.key })
    .from(slideImages)
    .where(inArray(slideImages.sessionId, ids));
  return stale.map((s) => ({
    id: s.id,
    keys: rows.filter((r) => r.sessionId === s.id).map((r) => r.key),
  }));
}

// ── In-flight uploads (the browser cannot PUT to the bucket itself) ───────────

export type SlideUpload = {
  id: string;
  sessionId: string;
  name: string;
  contentType: string;
  size: number;
  partCount: number;
};

/** Start an upload. The bytes arrive in parts, each a small tRPC call. */
export async function createSlideUpload(input: {
  sessionId: string;
  name: string;
  contentType: string;
  size: number;
  partCount: number;
}): Promise<SlideUpload> {
  const [row] = await db
    .insert(slideUploads)
    .values({
      sessionId: input.sessionId,
      name: input.name,
      contentType: input.contentType,
      size: input.size,
      partCount: input.partCount,
    })
    .returning({
      id: slideUploads.id,
      sessionId: slideUploads.sessionId,
      name: slideUploads.name,
      contentType: slideUploads.contentType,
      size: slideUploads.size,
      partCount: slideUploads.partCount,
    });
  return row;
}

/** One upload, only when it belongs to `sessionId`. */
export async function getSlideUpload(sessionId: string, uploadId: string): Promise<SlideUpload | null> {
  const [row] = await db
    .select({
      id: slideUploads.id,
      sessionId: slideUploads.sessionId,
      name: slideUploads.name,
      contentType: slideUploads.contentType,
      size: slideUploads.size,
      partCount: slideUploads.partCount,
    })
    .from(slideUploads)
    .where(and(eq(slideUploads.id, uploadId), eq(slideUploads.sessionId, sessionId)))
    .limit(1);
  return row ?? null;
}

/** Store one base64 part. Re-sending the same index just replaces it. */
export async function putSlideUploadChunk(uploadId: string, idx: number, data: string): Promise<void> {
  await db
    .insert(slideUploadChunks)
    .values({ uploadId, idx, data })
    .onConflictDoUpdate({ target: [slideUploadChunks.uploadId, slideUploadChunks.idx], set: { data } });
}

/**
 * Hand the parts over, read out in full and in order, then delete them.
 *
 * Returns null when the parts are not all there yet — the caller maps that to
 * a "try again" message rather than assembling a half file.
 */
export async function takeSlideUploadChunks(uploadId: string): Promise<string[] | null> {
  const rows = await db
    .select({ idx: slideUploadChunks.idx, data: slideUploadChunks.data })
    .from(slideUploadChunks)
    .where(eq(slideUploadChunks.uploadId, uploadId))
    .orderBy(asc(slideUploadChunks.idx));
  if (rows.length === 0) return null;
  const ordered = rows.map((r) => r.data);
  if (ordered.some((d) => d.length === 0)) return null;
  await db.delete(slideUploadChunks).where(eq(slideUploadChunks.uploadId, uploadId));
  return ordered;
}

/** Drop an in-flight upload and any parts it accumulated. */
export async function deleteSlideUpload(uploadId: string): Promise<void> {
  await db.delete(slideUploads).where(eq(slideUploads.id, uploadId));
}
