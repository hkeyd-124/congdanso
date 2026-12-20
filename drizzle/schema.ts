import { pgTable, uuid, text, timestamp, index, uniqueIndex, bigint, integer } from "drizzle-orm/pg-core";

// ─────────────────────────────────────────────────────────────────────────────
// SYSTEM TABLE — managed by the scaffold. The Agent MUST NOT redefine or drop
// the auth columns here; it only ADDS business tables below (DESIGN §5.1).
//
// `password_hash` is LOCAL-auth-only. It is deliberately confined to this table
// and to server/_core/auth.ts — it never appears in SessionUser or any tRPC
// output. A future SsoAuthProvider would leave it null and link identities via
// an external-subject column; business tables keep FK'ing users.id regardless,
// so switching auth providers needs no business-schema change.
// ─────────────────────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // null for SSO-linked users (future)
  name: text("name"),
  role: text("role").notNull().default("user"), // 'user' | 'admin'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// SYSTEM TABLE — managed by the scaffold, written by server/_core/storage.ts.
// The Agent MUST NOT redefine, rename or drop it: `_core` inserts into it, so a
// rename breaks `_core`. Rows are created by storageCommit() AFTER the upload
// landed, with size/contentType read back from object storage — never from the
// client — so a row cannot point at an object that does not exist AT COMMIT TIME.
//
// That guarantee can still go stale: the platform's owner-facing storage panel
// can delete the underlying object directly. It has no access to this app's
// database, so it cannot (and does not) delete the matching row here. A row
// existing is therefore NOT a guarantee its object still exists — treat a 404
// from `/app-storage/<key>` as an expected, handle-able case in the UI, not a
// bug. `/app-storage/<key>` is also unauthenticated (no session check), so the
// URL itself is the read capability — never store something there that must
// not leak to anyone who obtains the link.
export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Path relative to this app's storage prefix; served at /app-storage/<key>.
    key: text("key").notNull().unique(),
    // Nullable on purpose: a public "contact form with attachment" has no
    // logged-in uploader. set null (not cascade) on user delete — this table is
    // the app's ONLY index of its objects, so deleting the row would
    // permanently lose the ability to find the file.
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),                        // original filename, for display
    size: bigint("size", { mode: "number" }).notNull(),  // bigint: integer caps at ~2.1GB
    contentType: text("content_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("files_owner_idx").on(t.ownerId), index("files_created_idx").on(t.createdAt)],
);

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS TABLES — app "Cổng ứng dụng học sinh".
//
// The only sub-app that needs to know WHO is acting is Nhắn tin (chat), so it
// is the only one with tables. Sản phẩm số keeps everything in the visitor's
// own browser (localStorage) and has no server rows at all.
//
// `username` is the student's login name. The platform's `users` table keys on
// email, so signup stores a synthetic address (`<username>@hocsinh.local`) and
// the UNIQUE index on `users.email` is what actually blocks a duplicate login
// name; `profiles.username` carries the same UNIQUE as a second, explicit guard.
// ─────────────────────────────────────────────────────────────────────────────

/** One row per student. `publicId` is the 5-digit code friends search by. */
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    /** Storage key of the avatar, served at /app-storage/<key>. Null = initials. */
    avatarKey: text("avatar_key"),
    /** Exactly 5 digits, unique across the app — the "tìm bạn bằng ID" code. */
    publicId: text("public_id").notNull().unique(),
    /** Preferred chat colour theme (see shared/chat.ts CHAT_THEMES). */
    theme: text("theme").notNull().default("hong"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profiles_public_id_idx").on(t.publicId)],
);

/** A 1-1 thread or a group. `dmKey` dedupes a 1-1 pair; null for groups. */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(), // 'dm' | 'group'
    /** Group name. Null for a 1-1 thread (the other person's name is shown). */
    title: text("title"),
    /** Colour theme of this thread (see shared/chat.ts CHAT_THEMES). */
    theme: text("theme").notNull().default("hong"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Sorted "userA:userB" for a 1-1 thread, so the pair can only exist once. */
    dmKey: text("dm_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conversations_created_by_idx").on(t.createdBy)],
);

/** Who is in a thread, and how far they have read. */
export const conversationMembers = pgTable(
  "conversation_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Everything in this thread created after this instant is unread. */
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull().defaultNow(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("conversation_members_unique").on(t.conversationId, t.userId),
    index("conversation_members_user_idx").on(t.userId),
  ],
);

/** One message. `imageKey` is a storage key, not a URL. */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    imageKey: text("image_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

/** A saved contact. One-directional: adding someone does not add you back. */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contactUserId: uuid("contact_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("contacts_unique").on(t.userId, t.contactUserId),
    index("contacts_user_idx").on(t.userId),
  ],
);

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS TABLES — app "Trình chiếu ảnh" (instant photo slideshow).
//
// A classroom projector session. Two CAPABILITIES guard it, and neither is an
// identity — the whole point is that a student or a guest can send a photo from
// their phone without an account:
//   • `code`      — 4 digits, shown on the projector. Lets a phone JOIN and send.
//   • `hostToken` — a long random secret kept only in the operator's browser.
//                   Required to delete an image or close the session.
// So every procedure that touches these tables is a publicProcedure guarded by
// one of the two, and no row here is owner-scoped.
// ─────────────────────────────────────────────────────────────────────────────

/** One projector session. Deleted (with its images) when the operator closes it. */
export const slideSessions = pgTable(
  "slide_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Exactly 4 digits. UNIQUE, so two live sessions can never share a code. */
    code: text("code").notNull().unique(),
    /** Operator capability. Never sent to an uploader. */
    hostToken: text("host_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Bumped on every upload; drives the sweep of abandoned sessions. */
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("slide_sessions_activity_idx").on(t.lastActivityAt)],
);

/** One photo sent to a session. `key` is a storage key, not a URL. */
export const slideImages = pgTable(
  "slide_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => slideSessions.id, { onDelete: "cascade" }),
    /** Storage key, served at /app-storage/<key>. */
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    contentType: text("content_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("slide_images_session_idx").on(t.sessionId, t.createdAt)],
);

/**
 * A photo being uploaded, before it is a `slide_images` row.
 *
 * The browser cannot PUT straight to object storage (the bucket answers no CORS
 * preflight), so the bytes travel through the server in small tRPC parts and
 * are assembled here. The row is removed as soon as the object has landed in
 * storage and the `slide_images` row exists.
 */
export const slideUploads = pgTable(
  "slide_uploads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => slideSessions.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    /** How many parts the client said it will send. */
    partCount: integer("part_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("slide_uploads_session_idx").on(t.sessionId)],
);

/** One base64 part of an in-flight upload. `idx` runs 0..partCount-1 in order. */
export const slideUploadChunks = pgTable(
  "slide_upload_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploadId: uuid("upload_id")
      .notNull()
      .references(() => slideUploads.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    data: text("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("slide_upload_chunks_unique").on(t.uploadId, t.idx)],
);

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS TABLES — app "Bảng tin" (mạng xã hội).
//
// Dùng chung tài khoản + hồ sơ với Nhắn tin: mọi bảng ở đây chỉ trỏ tới
// `users.id` (và đọc tên/ảnh qua `profiles`), không có bảng user/profile riêng.
// ─────────────────────────────────────────────────────────────────────────────

/** Một bài đăng. `sharedFromPostId` khác null = bài chia sẻ lại (repost). */
export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull().default(""),
    imageKey: text("image_key"),
    sharedFromPostId: uuid("shared_from_post_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("posts_author_idx").on(t.authorId),
    index("posts_created_idx").on(t.createdAt),
    index("posts_shared_from_idx").on(t.sharedFromPostId),
  ],
);

/** Một cảm xúc của một người trên một bài. UNIQUE (postId, userId). */
export const postReactions = pgTable(
  "post_reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // like | heart | haha | wow | sad | angry
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("post_reactions_unique").on(t.postId, t.userId),
    index("post_reactions_post_idx").on(t.postId),
  ],
);

/** Một bình luận. */
export const postComments = pgTable(
  "post_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("post_comments_post_idx").on(t.postId, t.createdAt)],
);

/** Chuông thông báo: ai vừa thích / bình luận / chia sẻ bài của mình. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // like | comment | share
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_idx").on(t.userId, t.createdAt),
    index("notifications_unread_idx").on(t.userId, t.readAt),
  ],
);
