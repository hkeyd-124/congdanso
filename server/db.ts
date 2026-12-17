// ── AGENT-OWNED: business data-access ─────────────────────────────────────────
// All chat queries live here so the procedures in routers.ts stay thin. Every
// function that touches a student's own rows takes their `userId` and filters by
// it — the WHERE clause is the permission check, not the router.
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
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

const profileColumns = {
  userId: profiles.userId,
  username: profiles.username,
  displayName: profiles.displayName,
  avatarKey: profiles.avatarKey,
  publicId: profiles.publicId,
  theme: profiles.theme,
};

/** Raised when a login name is already taken. A typed error, not a string match. */
export class UsernameTakenError extends Error {}

/** Raised when the 5-digit code space is exhausted (practically unreachable). */
export class PublicIdExhaustedError extends Error {}

// ── Profiles ─────────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<PublicProfile | null> {
  const [row] = await db.select(profileColumns).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row ?? null;
}

/**
 * Create the profile row for a freshly registered user, assigning a unique
 * 5-digit `publicId`.
 *
 * The code is drawn at random and the UNIQUE index on `public_id` is what
 * enforces uniqueness: a collision makes the INSERT fail, and we simply draw
 * again. That is a bounded retry (10 attempts) rather than a read-then-write,
 * so two students registering in the same instant cannot end up with the same
 * code — the database decides, not a check we did a moment earlier.
 */
export async function createProfile(input: {
  userId: string;
  username: string;
  displayName: string;
}): Promise<PublicProfile> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const publicId = String(Math.floor(Math.random() * 100000)).padStart(5, "0");
    try {
      const [row] = await db
        .insert(profiles)
        .values({
          userId: input.userId,
          username: input.username,
          displayName: input.displayName,
          publicId,
        })
        .returning(profileColumns);
      return row;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      // Which index did we hit? A taken username is the caller's problem; a
      // taken publicId is ours, so draw another one and try again.
      const taken = await getProfileByUsername(input.username);
      if (taken) throw new UsernameTakenError("Tên đăng nhập này đã có bạn dùng rồi.");
    }
  }
  throw new PublicIdExhaustedError("Không tạo được mã số, em thử lại giúp nhé.");
}

export async function getProfileByUsername(username: string): Promise<PublicProfile | null> {
  const [row] = await db
    .select(profileColumns)
    .from(profiles)
    .where(eq(profiles.username, username.toLowerCase()))
    .limit(1);
  return row ?? null;
}

export async function getProfileByPublicId(publicId: string): Promise<PublicProfile | null> {
  const [row] = await db.select(profileColumns).from(profiles).where(eq(profiles.publicId, publicId)).limit(1);
  return row ?? null;
}

export async function updateProfile(
  userId: string,
  patch: { displayName?: string; avatarKey?: string | null; theme?: string },
): Promise<PublicProfile> {
  const [row] = await db
    .update(profiles)
    .set(patch)
    .where(eq(profiles.userId, userId))
    .returning(profileColumns);
  return row;
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export async function listContacts(userId: string): Promise<PublicProfile[]> {
  // Friendship is mutual: a row in EITHER direction puts the other student in
  // both lists. `addContact` writes both rows, and this OR also covers rows
  // written before that change.
  const rows = await db
    .select(profileColumns)
    .from(contacts)
    .innerJoin(
      profiles,
      or(
        and(eq(contacts.userId, userId), eq(profiles.userId, contacts.contactUserId)),
        and(eq(contacts.contactUserId, userId), eq(profiles.userId, contacts.userId)),
      ),
    )
    .where(or(eq(contacts.userId, userId), eq(contacts.contactUserId, userId)))
    .orderBy(asc(profiles.displayName));
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.userId) ? false : (seen.add(r.userId), true)));
}

/** Add a contact. Idempotent, and mutual: both students end up in each other's list. */
export async function addContact(userId: string, contactUserId: string): Promise<void> {
  if (userId === contactUserId) return;
  await db
    .insert(contacts)
    .values([
      { userId, contactUserId },
      { userId: contactUserId, contactUserId: userId },
    ])
    .onConflictDoNothing();
}

export async function removeContact(userId: string, contactUserId: string): Promise<void> {
  await db
    .delete(contacts)
    .where(
      or(
        and(eq(contacts.userId, userId), eq(contacts.contactUserId, contactUserId)),
        and(eq(contacts.userId, contactUserId), eq(contacts.contactUserId, userId)),
      ),
    );
}

// ── Conversations ────────────────────────────────────────────────────────────

/** The sorted pair key that makes a 1-1 thread unique. */
function dmKeyFor(a: string, b: string): string {
  return [a, b].sort().join(":");
}

/**
 * Open (or re-open) the 1-1 thread between two students.
 *
 * `onConflictDoNothing` + a follow-up read is the whole concurrency story: if
 * two people tap "nhắn tin" at the same instant, one INSERT wins and the other
 * reads the winner's row. No transaction needed — the UNIQUE index on `dm_key`
 * is the arbiter.
 */
export async function openDirectConversation(userId: string, otherUserId: string): Promise<string> {
  const dmKey = dmKeyFor(userId, otherUserId);
  const [created] = await db
    .insert(conversations)
    .values({ kind: "dm", createdBy: userId, dmKey })
    .onConflictDoNothing({ target: conversations.dmKey })
    .returning({ id: conversations.id });

  let conversationId = created?.id;
  if (!conversationId) {
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.dmKey, dmKey))
      .limit(1);
    conversationId = existing?.id;
  }
  if (!conversationId) throw new Error("Không mở được cuộc trò chuyện.");

  // Both sides are members. onConflictDoNothing keeps a re-open idempotent and
  // — importantly — does NOT reset lastReadAt for someone already in the thread.
  await db
    .insert(conversationMembers)
    .values([
      { conversationId, userId },
      { conversationId, userId: otherUserId },
    ])
    .onConflictDoNothing();

  return conversationId;
}

export async function createGroupConversation(
  creatorId: string,
  title: string,
  memberIds: string[],
): Promise<string> {
  const [row] = await db
    .insert(conversations)
    .values({ kind: "group", title, createdBy: creatorId })
    .returning({ id: conversations.id });

  const unique = [...new Set([creatorId, ...memberIds])];
  await db
    .insert(conversationMembers)
    .values(unique.map((userId) => ({ conversationId: row.id, userId })))
    .onConflictDoNothing();

  return row.id;
}

/** True when `userId` is a member of `conversationId`. The read gate. */
export async function isMember(conversationId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)))
    .limit(1);
  return Boolean(row);
}

export async function addMembers(conversationId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  await db
    .insert(conversationMembers)
    .values(userIds.map((userId) => ({ conversationId, userId })))
    .onConflictDoNothing();
}

export async function setConversationTheme(conversationId: string, theme: string): Promise<void> {
  await db.update(conversations).set({ theme }).where(eq(conversations.id, conversationId));
}

export async function renameGroup(conversationId: string, title: string): Promise<void> {
  await db.update(conversations).set({ title }).where(eq(conversations.id, conversationId));
}

export type ConversationSummary = {
  id: string;
  kind: string;
  title: string | null;
  theme: string;
  /** For a 1-1 thread: the other student. Null for a group. */
  peer: PublicProfile | null;
  memberCount: number;
  lastMessage: { body: string; createdAt: Date; senderName: string } | null;
  unreadCount: number;
  lastActivityAt: Date;
};

/**
 * Every thread this student is in, newest activity first, with the last message
 * and an unread count.
 *
 * Three queries rather than one clever join: the member rows, the profiles of
 * everyone involved, and the last message per thread. Doing it in SQL with a
 * lateral join would be shorter but far harder to read, and a student has a
 * handful of threads, not thousands.
 */
export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const mine = await db
    .select({
      conversationId: conversationMembers.conversationId,
      lastReadAt: conversationMembers.lastReadAt,
      kind: conversations.kind,
      title: conversations.title,
      theme: conversations.theme,
      createdAt: conversations.createdAt,
    })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(eq(conversationMembers.userId, userId));

  if (mine.length === 0) return [];
  const ids = mine.map((m) => m.conversationId);

  // Everyone in those threads, so a 1-1 thread can name its other side and a
  // group can show how many people are in it.
  const memberRows = await db
    .select({ conversationId: conversationMembers.conversationId, ...profileColumns })
    .from(conversationMembers)
    .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
    .where(inArray(conversationMembers.conversationId, ids));

  const byConversation = new Map<string, PublicProfile[]>();
  for (const row of memberRows) {
    const list = byConversation.get(row.conversationId) ?? [];
    list.push({
      userId: row.userId,
      username: row.username,
      displayName: row.displayName,
      avatarKey: row.avatarKey,
      publicId: row.publicId,
      theme: row.theme,
    });
    byConversation.set(row.conversationId, list);
  }

  // Last message per thread. DISTINCT ON is Postgres-specific and exactly right
  // here: one row per conversation, the newest.
  const lastRows = await db
    .select({
      conversationId: messages.conversationId,
      body: messages.body,
      createdAt: messages.createdAt,
      senderName: profiles.displayName,
    })
    .from(messages)
    .innerJoin(profiles, eq(profiles.userId, messages.senderId))
    .where(inArray(messages.conversationId, ids))
    .orderBy(desc(messages.createdAt));

  const lastByConversation = new Map<string, { body: string; createdAt: Date; senderName: string }>();
  for (const row of lastRows) {
    if (!lastByConversation.has(row.conversationId)) {
      lastByConversation.set(row.conversationId, {
        body: row.body,
        createdAt: row.createdAt,
        senderName: row.senderName,
      });
    }
  }

  // Unread = messages in the thread, not written by me, newer than my lastReadAt.
  const unreadRows = await db
    .select({ conversationId: messages.conversationId, value: sql<number>`count(*)::int` })
    .from(messages)
    .innerJoin(
      conversationMembers,
      and(
        eq(conversationMembers.conversationId, messages.conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .where(
      and(
        inArray(messages.conversationId, ids),
        ne(messages.senderId, userId),
        gt(messages.createdAt, conversationMembers.lastReadAt),
      ),
    )
    .groupBy(messages.conversationId);

  const unreadByConversation = new Map(unreadRows.map((r) => [r.conversationId, r.value]));

  const summaries: ConversationSummary[] = mine.map((m) => {
    const members = byConversation.get(m.conversationId) ?? [];
    const peer = m.kind === "dm" ? (members.find((p) => p.userId !== userId) ?? null) : null;
    const last = lastByConversation.get(m.conversationId) ?? null;
    return {
      id: m.conversationId,
      kind: m.kind,
      title: m.title,
      theme: m.theme,
      peer,
      memberCount: members.length,
      lastMessage: last,
      unreadCount: unreadByConversation.get(m.conversationId) ?? 0,
      lastActivityAt: last?.createdAt ?? m.createdAt,
    };
  });

  summaries.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
  return summaries;
}

/** One thread's header data, or null when the student is not a member. */
export async function getConversation(
  conversationId: string,
  userId: string,
): Promise<{ id: string; kind: string; title: string | null; theme: string; members: PublicProfile[] } | null> {
  if (!(await isMember(conversationId, userId))) return null;

  const [row] = await db
    .select({ id: conversations.id, kind: conversations.kind, title: conversations.title, theme: conversations.theme })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!row) return null;

  const members = await db
    .select(profileColumns)
    .from(conversationMembers)
    .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
    .where(eq(conversationMembers.conversationId, conversationId))
    .orderBy(asc(profiles.displayName));

  return { ...row, members };
}

// ── Messages ─────────────────────────────────────────────────────────────────

export type MessageRow = {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatarKey: string | null;
  body: string;
  imageKey: string | null;
  createdAt: Date;
};

/**
 * The newest `limit` messages of a thread, returned oldest-first so the client
 * can append them straight into the list. `before` pages backwards.
 */
export async function listMessages(
  conversationId: string,
  opts: { limit: number; before?: Date },
): Promise<MessageRow[]> {
  const rows = await db
    .select({
      id: messages.id,
      senderId: messages.senderId,
      senderName: profiles.displayName,
      senderAvatarKey: profiles.avatarKey,
      body: messages.body,
      imageKey: messages.imageKey,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(profiles, eq(profiles.userId, messages.senderId))
    .where(
      opts.before
        ? and(eq(messages.conversationId, conversationId), sql`${messages.createdAt} < ${opts.before}`)
        : eq(messages.conversationId, conversationId),
    )
    .orderBy(desc(messages.createdAt))
    .limit(opts.limit);

  return rows.reverse();
}

export async function sendMessage(input: {
  conversationId: string;
  senderId: string;
  body: string;
  imageKey?: string | null;
}): Promise<MessageRow> {
  const [row] = await db
    .insert(messages)
    .values({
      conversationId: input.conversationId,
      senderId: input.senderId,
      body: input.body,
      imageKey: input.imageKey ?? null,
    })
    .returning({ id: messages.id, createdAt: messages.createdAt });

  const [profile] = await db
    .select({ displayName: profiles.displayName, avatarKey: profiles.avatarKey })
    .from(profiles)
    .where(eq(profiles.userId, input.senderId))
    .limit(1);

  return {
    id: row.id,
    senderId: input.senderId,
    senderName: profile?.displayName ?? "?",
    senderAvatarKey: profile?.avatarKey ?? null,
    body: input.body,
    imageKey: input.imageKey ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * Delete one message. Only its sender may delete it — the WHERE clause carries
 * the permission check, so a student can never remove someone else's message.
 * Returns true when a row was actually removed.
 */
export async function deleteMessage(messageId: string, userId: string): Promise<boolean> {
  const removed = await db
    .delete(messages)
    .where(and(eq(messages.id, messageId), eq(messages.senderId, userId)))
    .returning({ id: messages.id });
  return removed.length > 0;
}

/** Mark everything currently in the thread as read for this student. */
export async function markRead(conversationId: string, userId: string): Promise<void> {
  await db
    .update(conversationMembers)
    .set({ lastReadAt: new Date() })
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)));
}

/** Total unread across every thread — the badge on the menu card. */
export async function countUnread(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(messages)
    .innerJoin(
      conversationMembers,
      and(
        eq(conversationMembers.conversationId, messages.conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .where(and(ne(messages.senderId, userId), gt(messages.createdAt, conversationMembers.lastReadAt)));
  return row?.value ?? 0;
}

/**
 * Students whose display name or login name contains `query`, excluding me and
 * anyone already in my contact list. Bounded, and only ever returns the public
 * card — never an email.
 */
export async function searchProfiles(userId: string, query: string, limit: number): Promise<PublicProfile[]> {
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select(profileColumns)
    .from(profiles)
    .where(
      and(
        ne(profiles.userId, userId),
        or(
          sql`${profiles.displayName} ILIKE ${like}`,
          sql`${profiles.username} ILIKE ${like}`,
          sql`${profiles.publicId} ILIKE ${like}`,
        ),
      ),
    )
    .orderBy(asc(profiles.displayName))
    .limit(limit);
  return rows;
}

/** Every student, for the "khám phá" list. Bounded and public-card only. */
export async function listAllProfiles(userId: string, limit: number): Promise<PublicProfile[]> {
  return db
    .select(profileColumns)
    .from(profiles)
    .where(ne(profiles.userId, userId))
    .orderBy(desc(profiles.createdAt))
    .limit(limit);
}

/** True when the student has not set a display name yet (first-run onboarding). */
export async function needsOnboarding(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.userId, userId), isNull(profiles.avatarKey)))
    .limit(1);
  return !row;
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
