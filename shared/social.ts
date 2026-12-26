// Shared between client and server: the 6 reaction kinds of the Bảng tin app.

export const REACTIONS = [
  { kind: "like", emoji: "👍", label: "Thích" },
  { kind: "heart", emoji: "❤️", label: "Yêu thích" },
  { kind: "haha", emoji: "😆", label: "Haha" },
  { kind: "wow", emoji: "😲", label: "Wow" },
  { kind: "sad", emoji: "😭", label: "Buồn" },
  { kind: "angry", emoji: "😡", label: "Tức giận" },
] as const;

export type ReactionKind = (typeof REACTIONS)[number]["kind"];

/** Bộ lọc bảng tin — thứ tự ưu tiên: mới nhất, tương tác, bình luận, chia sẻ. */
export const FEED_SORTS = [
  { key: "newest", label: "Tin mới nhất", emoji: "🆕" },
  { key: "engagement", label: "Nhiều tương tác", emoji: "🔥" },
  { key: "comments", label: "Nhiều bình luận", emoji: "💬" },
  { key: "shares", label: "Nhiều chia sẻ", emoji: "🔁" },
] as const;

export type FeedSort = (typeof FEED_SORTS)[number]["key"];

export const REACTION_KINDS = REACTIONS.map((r) => r.kind) as ReactionKind[];

export function reactionEmoji(kind: string | null | undefined): string {
  return REACTIONS.find((r) => r.kind === kind)?.emoji ?? "";
}

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước", hoặc ngày. */
export function timeAgo(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return "vừa xong";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} ngày trước`;
  return d.toLocaleDateString("vi-VN");
}
