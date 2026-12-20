// ── AGENT-OWNED: data-access cho app "Bảng tin" (mạng xã hội) ────────────────
// Dùng chung `users` + `profiles` với Nhắn tin. Mọi hàm ghi đều nhận `userId`
// của người đang thao tác và kiểm tra quyền bằng WHERE.
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "./_core/db";
import { notifications, postComments, postReactions, posts, profiles } from "../drizzle/schema";

export const REACTION_KINDS = ["like", "heart", "haha", "wow", "sad", "angry"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export type Author = {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  publicId: string;
};

export type FeedPost = {
  id: string;
  author: Author;
  body: string;
  imageKey: string | null;
  createdAt: Date;
  reactionCounts: Record<ReactionKind, number>;
  reactionTotal: number;
  myReaction: ReactionKind | null;
  commentCount: number;
  sharedFrom: {
    id: string;
    author: Author;
    body: string;
    imageKey: string | null;
    createdAt: Date;
  } | null;
};

const authorColumns = {
  userId: profiles.userId,
  username: profiles.username,
  displayName: profiles.displayName,
  avatarKey: profiles.avatarKey,
  publicId: profiles.publicId,
};

async function authorsFor(ids: string[]): Promise<Map<string, Author>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.select(authorColumns).from(profiles).where(inArray(profiles.userId, unique));
  return new Map(rows.map((r) => [r.userId, r]));
}

const fallbackAuthor = (userId: string): Author => ({
  userId,
  username: "hocsinh",
  displayName: "Học sinh",
  avatarKey: null,
  publicId: "00000",
});

function emptyCounts(): Record<ReactionKind, number> {
  return { like: 0, heart: 0, haha: 0, wow: 0, sad: 0, angry: 0 };
}

/** Bảng tin: mọi bài, mới nhất trước. `before` để tải thêm. */
export async function listFeed(viewerId: string, limit = 20, before?: Date): Promise<FeedPost[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(before ? lt(posts.createdAt, before) : undefined)
    .orderBy(desc(posts.createdAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const originIds = rows.map((r) => r.sharedFromPostId).filter((x): x is string => Boolean(x));

  const originRows = originIds.length
    ? await db.select().from(posts).where(inArray(posts.id, originIds))
    : [];

  const authorMap = await authorsFor([
    ...rows.map((r) => r.authorId),
    ...originRows.map((r) => r.authorId),
  ]);

  const reactionRows = await db
    .select({ postId: postReactions.postId, kind: postReactions.kind, userId: postReactions.userId })
    .from(postReactions)
    .where(inArray(postReactions.postId, ids));

  const commentRows = await db
    .select({ postId: postComments.postId, n: sql<number>`count(*)::int` })
    .from(postComments)
    .where(inArray(postComments.postId, ids))
    .groupBy(postComments.postId);

  const countsByPost = new Map<string, Record<ReactionKind, number>>();
  const mineByPost = new Map<string, ReactionKind>();
  for (const r of reactionRows) {
    const c = countsByPost.get(r.postId) ?? emptyCounts();
    if ((REACTION_KINDS as readonly string[]).includes(r.kind)) c[r.kind as ReactionKind] += 1;
    countsByPost.set(r.postId, c);
    if (r.userId === viewerId) mineByPost.set(r.postId, r.kind as ReactionKind);
  }
  const commentCountByPost = new Map(commentRows.map((r) => [r.postId, Number(r.n)]));
  const originById = new Map(originRows.map((r) => [r.id, r]));

  return rows.map((p) => {
    const counts = countsByPost.get(p.id) ?? emptyCounts();
    const origin = p.sharedFromPostId ? originById.get(p.sharedFromPostId) : undefined;
    return {
      id: p.id,
      author: authorMap.get(p.authorId) ?? fallbackAuthor(p.authorId),
      body: p.body,
      imageKey: p.imageKey,
      createdAt: p.createdAt,
      reactionCounts: counts,
      reactionTotal: Object.values(counts).reduce((a, b) => a + b, 0),
      myReaction: mineByPost.get(p.id) ?? null,
      commentCount: commentCountByPost.get(p.id) ?? 0,
      sharedFrom: origin
        ? {
            id: origin.id,
            author: authorMap.get(origin.authorId) ?? fallbackAuthor(origin.authorId),
            body: origin.body,
            imageKey: origin.imageKey,
            createdAt: origin.createdAt,
          }
        : null,
    };
  });
}

/** Bài của một người (trang cá nhân). */
export async function listPostsByAuthor(authorId: string, limit = 30): Promise<FeedPost[]> {
  const rows = await db
    .select({ id: posts.id })
    .from(posts)
    .where(eq(posts.authorId, authorId))
    .orderBy(desc(posts.createdAt))
    .limit(limit);
  if (rows.length === 0) return [];
  const all = await listFeed(authorId, 200);
  const wanted = new Set(rows.map((r) => r.id));
  return all.filter((p) => wanted.has(p.id));
}

export async function createPost(input: {
  authorId: string;
  body: string;
  imageKey: string | null;
}): Promise<{ id: string }> {
  const [row] = await db
    .insert(posts)
    .values({ authorId: input.authorId, body: input.body, imageKey: input.imageKey })
    .returning({ id: posts.id });
  return row;
}

export async function getPost(id: string) {
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  return row ?? null;
}

/** Xoá bài của chính mình. Bài chia sẻ trỏ tới nó được set null (không xoá dây chuyền). */
export async function deletePost(id: string, userId: string): Promise<boolean> {
  const [row] = await db
    .delete(posts)
    .where(and(eq(posts.id, id), eq(posts.authorId, userId)))
    .returning({ id: posts.id });
  if (!row) return false;
  await db.update(posts).set({ sharedFromPostId: null }).where(eq(posts.sharedFromPostId, id));
  return true;
}

/** Chia sẻ lại (repost): tạo bài mới trỏ về bài gốc, báo cho tác giả gốc. */
export async function sharePost(input: {
  userId: string;
  postId: string;
  body: string;
}): Promise<{ id: string } | null> {
  const origin = await getPost(input.postId);
  if (!origin) return null;
  // Chia sẻ một bài chia sẻ thì trỏ về bài gốc ban đầu.
  const rootId = origin.sharedFromPostId ?? origin.id;
  const root = rootId === origin.id ? origin : await getPost(rootId);
  if (!root) return null;

  const [row] = await db
    .insert(posts)
    .values({ authorId: input.userId, body: input.body, sharedFromPostId: root.id })
    .returning({ id: posts.id });

  if (root.authorId !== input.userId) {
    await db.insert(notifications).values({
      userId: root.authorId,
      actorId: input.userId,
      kind: "share",
      postId: row.id,
    });
  }
  return row;
}

/** Đặt / đổi / bỏ cảm xúc. Trả về cảm xúc hiện tại (null = đã bỏ). */
export async function setReaction(input: {
  userId: string;
  postId: string;
  kind: ReactionKind | null;
}): Promise<{ kind: ReactionKind | null }> {
  const post = await getPost(input.postId);
  if (!post) throw new Error("NOT_FOUND");

  if (input.kind === null) {
    await db
      .delete(postReactions)
      .where(and(eq(postReactions.postId, input.postId), eq(postReactions.userId, input.userId)));
    return { kind: null };
  }

  const [existing] = await db
    .select({ id: postReactions.id, kind: postReactions.kind })
    .from(postReactions)
    .where(and(eq(postReactions.postId, input.postId), eq(postReactions.userId, input.userId)))
    .limit(1);

  if (existing) {
    if (existing.kind !== input.kind) {
      await db.update(postReactions).set({ kind: input.kind }).where(eq(postReactions.id, existing.id));
    }
  } else {
    await db
      .insert(postReactions)
      .values({ postId: input.postId, userId: input.userId, kind: input.kind })
      .onConflictDoNothing();
  }

  if (post.authorId !== input.userId) {
    await db.insert(notifications).values({
      userId: post.authorId,
      actorId: input.userId,
      kind: "like",
      postId: post.id,
    });
  }
  return { kind: input.kind };
}

export type CommentRow = {
  id: string;
  postId: string;
  author: Author;
  body: string;
  createdAt: Date;
};

export async function listComments(postId: string): Promise<CommentRow[]> {
  const rows = await db
    .select({
      id: postComments.id,
      postId: postComments.postId,
      authorId: postComments.authorId,
      body: postComments.body,
      createdAt: postComments.createdAt,
    })
    .from(postComments)
    .where(eq(postComments.postId, postId))
    .orderBy(postComments.createdAt);
  const map = await authorsFor(rows.map((r) => r.authorId));
  return rows.map((r) => ({
    id: r.id,
    postId: r.postId,
    author: map.get(r.authorId) ?? fallbackAuthor(r.authorId),
    body: r.body,
    createdAt: r.createdAt,
  }));
}

export async function addComment(input: {
  userId: string;
  postId: string;
  body: string;
}): Promise<CommentRow | null> {
  const post = await getPost(input.postId);
  if (!post) return null;
  const [row] = await db
    .insert(postComments)
    .values({ postId: input.postId, authorId: input.userId, body: input.body })
    .returning();
  if (post.authorId !== input.userId) {
    await db.insert(notifications).values({
      userId: post.authorId,
      actorId: input.userId,
      kind: "comment",
      postId: post.id,
      commentId: row.id,
    });
  }
  const map = await authorsFor([input.userId]);
  return {
    id: row.id,
    postId: row.postId,
    author: map.get(input.userId) ?? fallbackAuthor(input.userId),
    body: row.body,
    createdAt: row.createdAt,
  };
}

export async function deleteComment(id: string, userId: string): Promise<boolean> {
  const [row] = await db
    .delete(postComments)
    .where(and(eq(postComments.id, id), eq(postComments.authorId, userId)))
    .returning({ id: postComments.id });
  return Boolean(row);
}

export type NotificationRow = {
  id: string;
  kind: string;
  postId: string;
  commentId: string | null;
  readAt: Date | null;
  createdAt: Date;
  actor: Author;
  postBody: string;
  postImageKey: string | null;
};

export async function listNotifications(userId: string, limit = 30): Promise<NotificationRow[]> {
  const rows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      postId: notifications.postId,
      commentId: notifications.commentId,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      actorId: notifications.actorId,
      postBody: posts.body,
      postImageKey: posts.imageKey,
    })
    .from(notifications)
    .innerJoin(posts, eq(posts.id, notifications.postId))
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  const map = await authorsFor(rows.map((r) => r.actorId));
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    postId: r.postId,
    commentId: r.commentId,
    readAt: r.readAt,
    createdAt: r.createdAt,
    actor: map.get(r.actorId) ?? fallbackAuthor(r.actorId),
    postBody: r.postBody,
    postImageKey: r.postImageKey,
  }));
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return Number(row?.n ?? 0);
}

export async function markNotificationsRead(userId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}
