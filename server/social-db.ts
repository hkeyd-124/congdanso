// ── AGENT-OWNED: data-access for the Social / Feed module ────────────────────
// All reads and writes use the server-only Supabase PostgREST client.
// The service-role key bypasses RLS, so every mutation is scoped by actor IDs.
import {
  countRows, deleteRows, insertRows, selectRows, supabaseRequest, updateRows, upsertRows,
} from "./services/supabase";

export const REACTION_KINDS = ["like", "heart", "haha", "wow", "sad", "angry"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export type Author = {
  userId: string; username: string; displayName: string; avatarKey: string | null; publicId: string;
};
export type FeedPost = {
  id: string; author: Author; body: string; imageKey: string | null; createdAt: Date;
  reactionCounts: Record<ReactionKind, number>; reactionTotal: number; myReaction: ReactionKind | null;
  commentCount: number; shareCount: number;
  sharedFrom: { id: string; author: Author; body: string; imageKey: string | null; createdAt: Date } | null;
};
type ProfileRow = {
  user_id: string; username: string; display_name: string; avatar_key: string | null; public_id: string;
};
type PostRow = {
  id: string; author_id: string; body: string; image_key: string | null;
  shared_from_post_id: string | null; created_at: string;
};
type EngagementRow = { post_id: string; reaction_kind: string | null; reaction_count: number | string; my_reaction: string | null; comment_count: number | string };
type CommentRowDb = { id: string; post_id: string; author_id: string; body: string; created_at: string };
type NotificationDbRow = {
  id: string; user_id: string; actor_id: string; kind: string; post_id: string;
  comment_id: string | null; read_at: string | null; created_at: string;
};
const PROFILE_FIELDS = "user_id,username,display_name,avatar_key,public_id";
const POST_FIELDS = "id,author_id,body,image_key,shared_from_post_id,created_at";
const fallbackAuthor = (userId: string): Author => ({
  userId, username: "hocsinh", displayName: "Học sinh", avatarKey: null, publicId: "00000",
});
function mapAuthor(row: ProfileRow): Author {
  return { userId: row.user_id, username: row.username, displayName: row.display_name,
    avatarKey: row.avatar_key, publicId: row.public_id };
}
async function authorsFor(ids: string[]): Promise<Map<string, Author>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await selectRows<ProfileRow>("profiles", {
    user_id: `in.(${unique.join(",")})`, select: PROFILE_FIELDS,
  });
  return new Map(rows.map((row) => [row.user_id, mapAuthor(row)]));
}
function emptyCounts(): Record<ReactionKind, number> {
  return { like: 0, heart: 0, haha: 0, wow: 0, sad: 0, angry: 0 };
}
function mapPostRow(row: PostRow) {
  return { id: row.id, authorId: row.author_id, body: row.body, imageKey: row.image_key,
    sharedFromPostId: row.shared_from_post_id, createdAt: new Date(row.created_at) };
}
async function buildFeed(rows: PostRow[], viewerId: string): Promise<FeedPost[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const originIds = [...new Set(rows.map((row) => row.shared_from_post_id).filter((id): id is string => Boolean(id)))];
  const [origins, engagement, shareRows] = await Promise.all([
    originIds.length ? selectRows<PostRow>("posts", {
      id: `in.(${originIds.join(",")})`, select: POST_FIELDS,
    }) : Promise.resolve([]),
    supabaseRequest<EngagementRow[]>("get_post_engagement", {
      method: "POST", isRpc: true, body: { p_post_ids: ids, p_viewer_id: viewerId },
    }),
    selectRows<{ shared_from_post_id: string }>("posts", {
      shared_from_post_id: `in.(${ids.join(",")})`, select: "shared_from_post_id",
    }),
  ]);
  const authorMap = await authorsFor([...rows.map((r) => r.author_id), ...origins.map((r) => r.author_id)]);
  const countsByPost = new Map<string, Record<ReactionKind, number>>();
  const mineByPost = new Map<string, ReactionKind>();
  const commentsByPost = new Map<string, number>();
  const sharesByPost = new Map<string, number>();
  for (const row of shareRows) {
    sharesByPost.set(row.shared_from_post_id, (sharesByPost.get(row.shared_from_post_id) ?? 0) + 1);
  }
  for (const row of engagement) {
    const counts = countsByPost.get(row.post_id) ?? emptyCounts();
    if (row.reaction_kind && (REACTION_KINDS as readonly string[]).includes(row.reaction_kind)) {
      counts[row.reaction_kind as ReactionKind] = Number(row.reaction_count);
    }
    countsByPost.set(row.post_id, counts);
    if (row.my_reaction && (REACTION_KINDS as readonly string[]).includes(row.my_reaction)) {
      mineByPost.set(row.post_id, row.my_reaction as ReactionKind);
    }
    commentsByPost.set(row.post_id, Number(row.comment_count));
  }
  const originById = new Map(origins.map((row) => [row.id, row]));
  return rows.map((post) => {
    const counts = countsByPost.get(post.id) ?? emptyCounts();
    const origin = post.shared_from_post_id ? originById.get(post.shared_from_post_id) : undefined;
    return {
      id: post.id,
      author: authorMap.get(post.author_id) ?? fallbackAuthor(post.author_id),
      body: post.body, imageKey: post.image_key, createdAt: new Date(post.created_at),
      reactionCounts: counts, reactionTotal: Object.values(counts).reduce((sum, n) => sum + n, 0),
      myReaction: mineByPost.get(post.id) ?? null, commentCount: commentsByPost.get(post.id) ?? 0,
      shareCount: sharesByPost.get(post.id) ?? 0,
      sharedFrom: origin ? {
        id: origin.id, author: authorMap.get(origin.author_id) ?? fallbackAuthor(origin.author_id),
        body: origin.body, imageKey: origin.image_key, createdAt: new Date(origin.created_at),
      } : null,
    };
  });
}

export type FeedSort = "newest" | "engagement" | "comments" | "shares";

/** Feed ordered by the chosen filter. "newest" is newest-first; the other
 *  filters rank the most recent 200 posts by their metric, with ties broken
 *  in priority order: newest -> engagement -> comments -> shares. */
export async function listFeed(
  viewerId: string, limit = 20, before?: Date, sort: FeedSort = "newest",
): Promise<FeedPost[]> {
  const cap = Math.max(1, Math.min(limit, 50));
  if (sort === "newest") {
    const rows = await selectRows<PostRow>("posts", {
      ...(before ? { created_at: `lt.${before.toISOString()}` } : {}),
      select: POST_FIELDS, order: "created_at.desc", limit: cap,
    });
    return buildFeed(rows, viewerId);
  }
  const rows = await selectRows<PostRow>("posts", {
    select: POST_FIELDS, order: "created_at.desc", limit: 200,
  });
  const posts = await buildFeed(rows, viewerId);
  const score = (p: FeedPost) =>
    sort === "engagement" ? p.reactionTotal + p.commentCount + p.shareCount
      : sort === "comments" ? p.commentCount
        : p.shareCount;
  return posts
    .sort((a, b) =>
      score(b) - score(a)
      || b.reactionTotal - a.reactionTotal
      || b.commentCount - a.commentCount
      || b.shareCount - a.shareCount
      || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, cap);
}

/** Posts authored by one student, newest-first. */
export async function listPostsByAuthor(authorId: string, limit = 30): Promise<FeedPost[]> {
  const rows = await selectRows<PostRow>("posts", {
    author_id: `eq.${authorId}`, select: POST_FIELDS,
    order: "created_at.desc", limit: Math.max(1, Math.min(limit, 100)),
  });
  return buildFeed(rows, authorId);
}

export async function createPost(input: {
  authorId: string; body: string; imageKey: string | null;
}): Promise<{ id: string }> {
  const [row] = await insertRows<{ id: string }>("posts", {
    author_id: input.authorId, body: input.body, image_key: input.imageKey,
  });
  if (!row) throw new Error("Không tạo được bài đăng.");
  return row;
}

export async function getPost(id: string) {
  const [row] = await selectRows<PostRow>("posts", { id: `eq.${id}`, select: POST_FIELDS, limit: 1 });
  return row ? mapPostRow(row) : null;
}

/** Delete own post; FK ON DELETE SET NULL preserves reposts of the original. */
export async function deletePost(id: string, userId: string): Promise<boolean> {
  const removed = await deleteRows<{ id: string }>("posts", {
    id: `eq.${id}`, author_id: `eq.${userId}`,
  });
  return removed.length > 0;
}

export async function sharePost(input: {
  userId: string; postId: string; body: string;
}): Promise<{ id: string } | null> {
  const origin = await getPost(input.postId);
  if (!origin) return null;
  const rootId = origin.sharedFromPostId ?? origin.id;
  const root = rootId === origin.id ? origin : await getPost(rootId);
  if (!root) return null;
  const [row] = await insertRows<{ id: string }>("posts", {
    author_id: input.userId, body: input.body, shared_from_post_id: root.id,
  });
  if (!row) throw new Error("Không chia sẻ được bài viết.");
  if (root.authorId !== input.userId) {
    await insertRows("notifications", {
      user_id: root.authorId, actor_id: input.userId, kind: "share", post_id: row.id,
    });
  }
  return row;
}

export async function setReaction(input: {
  userId: string; postId: string; kind: ReactionKind | null;
}): Promise<{ kind: ReactionKind | null }> {
  const post = await getPost(input.postId);
  if (!post) throw new Error("NOT_FOUND");
  if (input.kind === null) {
    await deleteRows("post_reactions", { post_id: `eq.${input.postId}`, user_id: `eq.${input.userId}` });
    return { kind: null };
  }
  await upsertRows("post_reactions", [{
    post_id: input.postId, user_id: input.userId, kind: input.kind,
  }], "post_id,user_id");
  if (post.authorId !== input.userId) {
    await insertRows("notifications", {
      user_id: post.authorId, actor_id: input.userId, kind: "like", post_id: post.id,
    });
  }
  return { kind: input.kind };
}

export type CommentRow = {
  id: string; postId: string; author: Author; body: string; createdAt: Date;
};
export async function listComments(postId: string): Promise<CommentRow[]> {
  const rows = await selectRows<CommentRowDb>("post_comments", {
    post_id: `eq.${postId}`, select: "id,post_id,author_id,body,created_at", order: "created_at.asc",
  });
  const authors = await authorsFor(rows.map((row) => row.author_id));
  return rows.map((row) => ({
    id: row.id, postId: row.post_id,
    author: authors.get(row.author_id) ?? fallbackAuthor(row.author_id),
    body: row.body, createdAt: new Date(row.created_at),
  }));
}
export async function addComment(input: {
  userId: string; postId: string; body: string;
}): Promise<CommentRow | null> {
  const post = await getPost(input.postId);
  if (!post) return null;
  const [row] = await insertRows<CommentRowDb>("post_comments", {
    post_id: input.postId, author_id: input.userId, body: input.body,
  });
  if (!row) throw new Error("Không thêm được bình luận.");
  if (post.authorId !== input.userId) {
    await insertRows("notifications", {
      user_id: post.authorId, actor_id: input.userId, kind: "comment",
      post_id: post.id, comment_id: row.id,
    });
  }
  const authors = await authorsFor([input.userId]);
  return {
    id: row.id, postId: row.post_id,
    author: authors.get(input.userId) ?? fallbackAuthor(input.userId),
    body: row.body, createdAt: new Date(row.created_at),
  };
}
export async function deleteComment(id: string, userId: string): Promise<boolean> {
  const removed = await deleteRows<{ id: string }>("post_comments", {
    id: `eq.${id}`, author_id: `eq.${userId}`,
  });
  return removed.length > 0;
}

export type NotificationRow = {
  id: string; kind: string; postId: string; commentId: string | null;
  readAt: Date | null; createdAt: Date; actor: Author; postBody: string; postImageKey: string | null;
};
export async function listNotifications(userId: string, limit = 30): Promise<NotificationRow[]> {
  const rows = await selectRows<NotificationDbRow>("notifications", {
    user_id: `eq.${userId}`, select: "id,user_id,actor_id,kind,post_id,comment_id,read_at,created_at",
    order: "created_at.desc", limit: Math.max(1, Math.min(limit, 100)),
  });
  if (!rows.length) return [];
  const postIds = [...new Set(rows.map((row) => row.post_id))];
  const postRows = await selectRows<PostRow>("posts", {
    id: `in.(${postIds.join(",")})`, select: POST_FIELDS,
  });
  const postById = new Map(postRows.map((row) => [row.id, row]));
  const authors = await authorsFor(rows.map((row) => row.actor_id));
  return rows.flatMap((row) => {
    const post = postById.get(row.post_id);
    if (!post) return [];
    return [{
      id: row.id, kind: row.kind, postId: row.post_id, commentId: row.comment_id,
      readAt: row.read_at ? new Date(row.read_at) : null, createdAt: new Date(row.created_at),
      actor: authors.get(row.actor_id) ?? fallbackAuthor(row.actor_id),
      postBody: post.body, postImageKey: post.image_key,
    }];
  });
}
export async function countUnreadNotifications(userId: string): Promise<number> {
  return countRows("notifications", { user_id: `eq.${userId}`, read_at: "is.null" });
}
export async function markNotificationsRead(userId: string): Promise<void> {
  await updateRows("notifications", {
    user_id: `eq.${userId}`, read_at: "is.null",
  }, { read_at: new Date().toISOString() });
}
