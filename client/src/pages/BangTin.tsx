import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/_core/trpc";
import { useAuth } from "@/_core/useAuth";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { GameFrame } from "@/components/GameFrame";
import { Button } from "@/components/ui/button";
import { FEED_SORTS, REACTIONS, timeAgo, type FeedSort, type ReactionKind } from "@shared/social";

type FeedPost = {
  id: string;
  author: { userId: string; username: string; displayName: string; avatarKey: string | null; publicId: string };
  body: string;
  imageKey: string | null;
  createdAt: Date | string;
  reactionCounts: Record<ReactionKind, number>;
  reactionTotal: number;
  myReaction: ReactionKind | null;
  commentCount: number;
  shareCount: number;
  sharedFrom: {
    id: string;
    author: { userId: string; username: string; displayName: string; avatarKey: string | null; publicId: string };
    body: string;
    imageKey: string | null;
    createdAt: Date | string;
  } | null;
};

// App "Bảng tin" — mạng xã hội đơn giản: đăng bài, chia sẻ lại, 6 cảm xúc,
// bình luận, chuông thông báo. Dùng chung tài khoản + hồ sơ với Nhắn tin.
export default function BangTin() {
  const { logout } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const profile = trpc.profile.me.useQuery();
  // Bộ lọc tự động: mặc định "Tin mới nhất" (ưu tiên 1) — tin mới tự hiện lên đầu
  // mà không cần thao tác gì; các bộ lọc còn lại tự sắp xếp lại mỗi lần dữ liệu đổi.
  const [sort, setSort] = useState<FeedSort>("newest");
  const feedKey = { limit: 30, sort };
  const feed = trpc.social.feed.useQuery(feedKey, { refetchInterval: 3000 });
  const unread = trpc.social.unreadNotifications.useQuery(undefined, { refetchInterval: 4000 });

  const [body, setBody] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBell, setShowBell] = useState(false);
  const [tab, setTab] = useState<"feed" | "homework">("feed");
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadUrl = trpc.files.uploadUrl.useMutation();
  const commit = trpc.files.commit.useMutation();
  // Optimistic post: the new card shows up the instant "Đăng bài" is pressed.
  const createPost = trpc.social.createPost.useMutation({
    onMutate: async (input) => {
      const key = feedKey;
      await utils.social.feed.cancel(key);
      const prev = utils.social.feed.getData(key);
      const me = profile.data;
      const temp: FeedPost = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        author: {
          userId: me?.userId ?? "",
          username: me?.username ?? "",
          displayName: me?.displayName ?? "Bạn",
          avatarKey: me?.avatarKey ?? null,
          publicId: me?.publicId ?? "",
        },
        body: input.body ?? "",
        imageKey: input.imageKey ?? null,
        createdAt: new Date(),
        reactionCounts: { like: 0, heart: 0, haha: 0, wow: 0, sad: 0, angry: 0 },
        reactionTotal: 0,
        myReaction: null,
        commentCount: 0,
        shareCount: 0,
        sharedFrom: null,
      };
      utils.social.feed.setData(key, (old) => [temp, ...(old ?? [])] as NonNullable<typeof old>);
      return { prev, key };
    },
    onError: (e, _input, ctx) => {
      if (ctx?.prev) utils.social.feed.setData(ctx.key, ctx.prev);
      setError(e.message);
    },
    onSuccess: () => {
      setBody("");
      setImageKey(null);
    },
    onSettled: () => {
      void utils.social.feed.invalidate();
    },
  });

  const themeId = profile.data?.theme ?? "hong";

  async function onPickImage(file: File) {
    setError(null);
    setUploading(true);
    try {
      const { key, uploadUrl: url } = await uploadUrl.mutateAsync({
        name: file.name || "anh.png",
        contentType: (file.type || "image/png") as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
      });
      const res = await fetch(url, { method: "PUT", body: file, headers: { "content-type": file.type } });
      if (!res.ok) throw new Error("Tải ảnh lên chưa được.");
      await commit.mutateAsync({ key, name: file.name || "anh.png" });
      setImageKey(key);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tải ảnh lên chưa được.");
    } finally {
      setUploading(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!body.trim() && !imageKey) {
      setError("Em viết gì đó hoặc thêm ảnh nhé.");
      return;
    }
    createPost.mutate({ body: body.trim(), imageKey });
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2">
        <Link to="/">
          <a className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">← Về menu</a>
        </Link>
        <span className="text-sm font-semibold text-muted-foreground">Bảng tin</span>
      </div>

      <ChatShell themeId={themeId} className="min-h-0 flex-1">
        <div
          className={
            tab === "homework"
              ? "mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-hidden px-0 pb-0 pt-0 sm:px-6 sm:pb-4 sm:pt-5 [@media(max-height:700px)]:pb-2 [@media(max-height:700px)]:pt-2"
              : "mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-4 pb-12 pt-5 sm:px-6"
          }
        >
          <header
            className={
              tab === "homework"
                ? "mb-4 flex items-center justify-between gap-3 [@media(max-height:700px)]:mb-2 [@media(max-height:700px)]:hidden"
                : "mb-4 flex items-center justify-between gap-3"
            }
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-2xl text-xl text-white shadow-sm"
                style={{ background: "linear-gradient(135deg, #7C5CD6, #5B8DEF)" }}
                aria-hidden="true"
              >
                📰
              </span>
              <div>
                <h1 className="font-display text-2xl font-extrabold leading-tight">Bảng tin</h1>
                {profile.data && (
                  <p className="text-xs text-[var(--chat-ink-soft)]">
                    {profile.data.displayName} · ID {profile.data.publicId}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Thông báo"
                className="relative flex h-10 w-10 items-center justify-center rounded-full text-lg hover:bg-[var(--chat-bg)]"
                onClick={() => setShowBell((v) => !v)}
              >
                🔔
                {(unread.data ?? 0) > 0 && (
                  <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E8557F] px-1 text-[11px] font-bold text-white">
                    {unread.data}
                  </span>
                )}
              </button>
              <Link to="/bang-tin/ho-so">
                <a
                  aria-label="Trang cá nhân"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-lg hover:bg-[var(--chat-bg)]"
                >
                  👤
                </a>
              </Link>
              <button
                type="button"
                aria-label="Đăng xuất"
                className="flex h-10 w-10 items-center justify-center rounded-full text-lg hover:bg-[var(--chat-bg)]"
                onClick={() => { void (async () => {
                  await logout();
                  navigate("/nhan-tin/dang-nhap");
                })(); }}
              >
                ↪
              </button>
            </div>
          </header>

          {/* Tabs — cùng kiểu với tab Bài tập của app Nhắn tin */}
          <div
            className={
              tab === "homework"
                ? "mx-4 mb-2 flex rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] p-1 sm:mx-0 sm:mb-4 [@media(max-height:700px)]:mb-2"
                : "mb-4 flex rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] p-1"
            }
          >
            <button
              type="button"
              onClick={() => setTab("feed")}
              className="flex flex-1 items-center justify-center gap-2 rounded-full py-2 text-sm font-semibold transition-colors"
              style={
                tab === "feed"
                  ? { backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }
                  : { color: "var(--chat-ink-soft)" }
              }
            >
              📰 Bảng tin
            </button>
            <button
              type="button"
              onClick={() => setTab("homework")}
              className="flex flex-1 items-center justify-center gap-2 rounded-full py-2 text-sm font-semibold transition-colors"
              style={
                tab === "homework"
                  ? { backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }
                  : { color: "var(--chat-ink-soft)" }
              }
            >
              📖 Bài tập
            </button>
          </div>

          {tab === "homework" ? (
            <GameFrame
              title="Bài tập — Em thông minh khi sử dụng mạng xã hội"
              src="/bang-tin-bai-tap/index.html"
            />
          ) : (
            <>
          {showBell && <NotificationPanel onClose={() => setShowBell(false)} />}

          {/* Ô đăng bài */}
          <form
            onSubmit={onSubmit}
            className="mb-5 rounded-3xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4"
          >
            <div className="flex gap-3">
              <Avatar name={profile.data?.displayName ?? "Em"} avatarKey={profile.data?.avatarKey} size={40} />
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Em đang nghĩ gì? Viết lên bảng tin nhé…"
                rows={3}
                maxLength={2000}
                className="min-h-[72px] flex-1 resize-none rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--chat-accent)]"
              />
            </div>
            {imageKey && (
              <div className="mt-3 flex items-center gap-2">
                <img src={`/app-storage/${imageKey}`} alt="" className="h-20 w-20 rounded-xl object-cover" />
                <button
                  type="button"
                  className="text-sm font-semibold text-[var(--chat-accent)]"
                  onClick={() => setImageKey(null)}
                >
                  Bỏ ảnh
                </button>
              </div>
            )}
            {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
            <div className="mt-3 flex items-center justify-between gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onPickImage(f);
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? "Đang tải ảnh…" : "🖼️ Thêm ảnh"}
              </Button>
              <Button type="submit" className="rounded-full" disabled={createPost.isPending}>
                {createPost.isPending ? "Đang đăng…" : "Đăng bài"}
              </Button>
            </div>
          </form>

          {/* Bộ lọc — tự xoay vòng, bấm để ghim */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {FEED_SORTS.map((f) => {
              const on = sort === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSort(f.key)}
                  className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    borderColor: on ? "var(--chat-accent)" : "var(--chat-line)",
                    backgroundColor: on ? "var(--chat-accent)" : "var(--chat-surface)",
                    color: on ? "var(--chat-accent-ink)" : "var(--chat-ink-soft)",
                  }}
                >
                  <span>{f.emoji}</span>
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Danh sách bài */}
          {feed.isLoading ? (
            <p className="py-10 text-center text-sm text-[var(--chat-ink-soft)]">Đang tải bảng tin…</p>
          ) : feed.error ? (
            <p className="py-10 text-center text-sm text-destructive">Không tải được bảng tin: {feed.error.message}</p>
          ) : (feed.data ?? []).length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--chat-line)] bg-[var(--chat-surface)] px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--chat-bg)] text-2xl">
                📝
              </div>
              <p className="font-display text-lg font-bold">Bảng tin còn trống</p>
              <p className="mt-1 text-sm text-[var(--chat-ink-soft)]">
                Hãy là người đầu tiên đăng bài — viết vài dòng ở ô phía trên nhé.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {(feed.data as FeedPost[]).map((p) => (
                <PostCard key={p.id} post={p} myUserId={profile.data?.userId ?? null} me={profile.data ?? null} feedKey={feedKey} />
              ))}
            </div>
          )}
            </>
          )}
        </div>
      </ChatShell>
    </div>
  );
}

function NotificationPanel({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const list = trpc.social.notifications.useQuery();
  const markRead = trpc.social.markNotificationsRead.useMutation({
    onSuccess: () => {
      void utils.social.unreadNotifications.invalidate();
      void utils.social.notifications.invalidate();
    },
  });

  return (
    <section className="mb-5 rounded-3xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Thông báo</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="text-sm font-semibold text-[var(--chat-accent)]"
            onClick={() => markRead.mutate()}
          >
            Đánh dấu đã đọc
          </button>
          <button type="button" className="text-sm text-[var(--chat-ink-soft)]" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
      {list.isLoading ? (
        <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải…</p>
      ) : (list.data ?? []).length === 0 ? (
        <p className="text-sm text-[var(--chat-ink-soft)]">Chưa có thông báo nào.</p>
      ) : (
        <ul className="space-y-2">
          {(list.data ?? []).map((n) => (
            <li
              key={n.id}
              className="flex items-start gap-3 rounded-2xl px-2 py-2"
              style={{ backgroundColor: n.readAt ? "transparent" : "var(--chat-bg)" }}
            >
              <Avatar name={n.actor.displayName} avatarKey={n.actor.avatarKey} size={36} />
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <strong>{n.actor.displayName}</strong>{" "}
                  {n.kind === "like" ? "đã thả cảm xúc vào bài của em" : n.kind === "comment" ? "đã bình luận bài của em" : "đã chia sẻ bài của em"}
                </p>
                <p className="truncate text-xs text-[var(--chat-ink-soft)]">
                  {n.postBody || "(bài có ảnh)"} · {timeAgo(n.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PostCard({
  post,
  myUserId,
  me,
  feedKey,
}: {
  post: FeedPost;
  myUserId: string | null;
  me: { userId: string; username: string; displayName: string; avatarKey: string | null; publicId: string } | null;
  feedKey: { limit: number; sort: FeedSort };
}) {
  const utils = trpc.useUtils();
  const [showComments, setShowComments] = useState(false);
  const [comment, setComment] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareBody, setShareBody] = useState("");

  // Optimistic reaction: the emoji lights up and the count moves immediately.
  const react = trpc.social.react.useMutation({
    onMutate: async (input) => {
      const key = feedKey;
      await utils.social.feed.cancel(key);
      const prev = utils.social.feed.getData(key);
      utils.social.feed.setData(key, (old) =>
        (old ?? []).map((p) => {
          if (p.id !== input.postId) return p;
          const counts = { ...p.reactionCounts };
          if (p.myReaction) counts[p.myReaction] = Math.max(0, (counts[p.myReaction] ?? 0) - 1);
          if (input.kind) counts[input.kind] = (counts[input.kind] ?? 0) + 1;
          const total = Object.values(counts).reduce((a, b) => a + b, 0);
          return { ...p, reactionCounts: counts, reactionTotal: total, myReaction: input.kind };
        }),
      );
      return { prev, key };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) utils.social.feed.setData(ctx.key, ctx.prev);
    },
    onSettled: () => void utils.social.feed.invalidate(),
  });
  const remove = trpc.social.deletePost.useMutation({
    onMutate: async (input) => {
      const key = feedKey;
      await utils.social.feed.cancel(key);
      const prev = utils.social.feed.getData(key);
      utils.social.feed.setData(key, (old) => (old ?? []).filter((p) => p.id !== input.id));
      return { prev, key };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) utils.social.feed.setData(ctx.key, ctx.prev);
    },
    onSettled: () => void utils.social.feed.invalidate(),
  });
  const share = trpc.social.share.useMutation({
    onSuccess: () => {
      setSharing(false);
      setShareBody("");
      void utils.social.feed.invalidate();
    },
  });
  const comments = trpc.social.comments.useQuery(
    { postId: post.id },
    { enabled: showComments, refetchInterval: showComments ? 4000 : false },
  );
  // Optimistic comment: it appears in the thread and the counter ticks up at once.
  const addComment = trpc.social.addComment.useMutation({
    onMutate: async (input) => {
      const ckey = { postId: post.id };
      const fkey = feedKey;
      await utils.social.comments.cancel(ckey);
      await utils.social.feed.cancel(fkey);
      const prevComments = utils.social.comments.getData(ckey);
      const prevFeed = utils.social.feed.getData(fkey);
      const temp = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        postId: post.id,
        author: {
          userId: me?.userId ?? "",
          username: me?.username ?? "",
          displayName: me?.displayName ?? "Bạn",
          avatarKey: me?.avatarKey ?? null,
          publicId: me?.publicId ?? "",
        },
        body: input.body,
        createdAt: new Date(),
      };
      utils.social.comments.setData(ckey, (old) => [...(old ?? []), temp] as NonNullable<typeof old>);
      utils.social.feed.setData(fkey, (old) =>
        (old ?? []).map((p) => (p.id === post.id ? { ...p, commentCount: p.commentCount + 1 } : p)),
      );
      return { prevComments, prevFeed, ckey, fkey };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prevComments) utils.social.comments.setData(ctx.ckey, ctx.prevComments);
      if (ctx?.prevFeed) utils.social.feed.setData(ctx.fkey, ctx.prevFeed);
    },
    onSuccess: () => setComment(""),
    onSettled: () => {
      void utils.social.comments.invalidate({ postId: post.id });
      void utils.social.feed.invalidate();
    },
  });
  const delComment = trpc.social.deleteComment.useMutation({
    onMutate: async (input) => {
      const ckey = { postId: post.id };
      const fkey = feedKey;
      await utils.social.comments.cancel(ckey);
      await utils.social.feed.cancel(fkey);
      const prevComments = utils.social.comments.getData(ckey);
      const prevFeed = utils.social.feed.getData(fkey);
      utils.social.comments.setData(ckey, (old) => (old ?? []).filter((c) => c.id !== input.id));
      utils.social.feed.setData(fkey, (old) =>
        (old ?? []).map((p) =>
          p.id === post.id ? { ...p, commentCount: Math.max(0, p.commentCount - 1) } : p,
        ),
      );
      return { prevComments, prevFeed, ckey, fkey };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prevComments) utils.social.comments.setData(ctx.ckey, ctx.prevComments);
      if (ctx?.prevFeed) utils.social.feed.setData(ctx.fkey, ctx.prevFeed);
    },
    onSettled: () => {
      void utils.social.comments.invalidate({ postId: post.id });
      void utils.social.feed.invalidate();
    },
  });

  const isMine = myUserId === post.author.userId;

  return (
    <article className="rounded-3xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
      <div className="flex items-start gap-3">
        <Avatar name={post.author.displayName} avatarKey={post.author.avatarKey} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{post.author.displayName}</p>
          <p className="text-xs text-[var(--chat-ink-soft)]">
            @{post.author.username} · {timeAgo(post.createdAt)}
          </p>
        </div>
        {isMine && (
          <button
            type="button"
            aria-label="Xoá bài"
            className="rounded-full px-2 py-1 text-sm text-[var(--chat-ink-soft)] hover:bg-[var(--chat-bg)]"
            onClick={() => remove.mutate({ id: post.id })}
          >
            🗑️
          </button>
        )}
      </div>

      {post.sharedFrom && (
        <p className="mt-3 text-sm text-[var(--chat-ink-soft)]">
          🔁 <strong>{post.author.displayName}</strong> đã chia sẻ bài của{" "}
          <strong>{post.sharedFrom.author.displayName}</strong>
        </p>
      )}

      {post.body && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed">{post.body}</p>}

      {post.imageKey && (
        <img
          src={`/app-storage/${post.imageKey}`}
          alt=""
          className="mt-3 max-h-[420px] w-full rounded-2xl object-cover"
        />
      )}

      {post.sharedFrom && (
        <div className="mt-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-bg)] p-3">
          <div className="flex items-center gap-2">
            <Avatar name={post.sharedFrom.author.displayName} avatarKey={post.sharedFrom.author.avatarKey} size={32} />
            <div>
              <p className="text-sm font-semibold leading-tight">{post.sharedFrom.author.displayName}</p>
              <p className="text-xs text-[var(--chat-ink-soft)]">{timeAgo(post.sharedFrom.createdAt)}</p>
            </div>
          </div>
          {post.sharedFrom.body && (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{post.sharedFrom.body}</p>
          )}
          {post.sharedFrom.imageKey && (
            <img
              src={`/app-storage/${post.sharedFrom.imageKey}`}
              alt=""
              className="mt-2 max-h-[320px] w-full rounded-xl object-cover"
            />
          )}
        </div>
      )}

      {/* Cảm xúc */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {REACTIONS.map((r) => {
          const on = post.myReaction === r.kind;
          const n = post.reactionCounts[r.kind] ?? 0;
          return (
            <button
              key={r.kind}
              type="button"
              aria-label={r.label}
              title={r.label}
              onClick={() => react.mutate({ postId: post.id, kind: on ? null : r.kind })}
              className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm transition-colors"
              style={{
                borderColor: on ? "var(--chat-accent)" : "var(--chat-line)",
                backgroundColor: on ? "var(--chat-accent)" : "transparent",
                color: on ? "var(--chat-accent-ink)" : "var(--chat-ink)",
              }}
            >
              <span>{r.emoji}</span>
              {n > 0 && <span className="text-xs font-semibold">{n}</span>}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-4 border-t border-[var(--chat-line)] pt-3 text-sm font-semibold">
        <button
          type="button"
          className="text-[var(--chat-ink-soft)] hover:text-[var(--chat-accent)]"
          onClick={() => setShowComments((v) => !v)}
        >
          💬 Bình luận ({post.commentCount})
        </button>
        <button
          type="button"
          className="text-[var(--chat-ink-soft)] hover:text-[var(--chat-accent)]"
          onClick={() => setSharing((v) => !v)}
        >
          🔁 Chia sẻ
        </button>
        {post.reactionTotal > 0 && (
          <span className="ml-auto text-xs font-normal text-[var(--chat-ink-soft)]">
            {post.reactionTotal} cảm xúc
          </span>
        )}
      </div>

      {sharing && (
        <div className="mt-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-bg)] p-3">
          <textarea
            value={shareBody}
            onChange={(e) => setShareBody(e.target.value)}
            placeholder="Viết gì đó khi chia sẻ (không bắt buộc)…"
            rows={2}
            maxLength={2000}
            className="w-full resize-none rounded-xl border border-[var(--chat-line)] bg-[var(--chat-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--chat-accent)]"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" className="rounded-full" onClick={() => setSharing(false)}>
              Huỷ
            </Button>
            <Button
              className="rounded-full"
              disabled={share.isPending}
              onClick={() => share.mutate({ postId: post.id, body: shareBody })}
            >
              {share.isPending ? "Đang chia sẻ…" : "Chia sẻ lên bảng tin"}
            </Button>
          </div>
        </div>
      )}

      {showComments && (
        <div className="mt-3 space-y-2">
          {comments.isLoading ? (
            <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải bình luận…</p>
          ) : (comments.data ?? []).length === 0 ? (
            <p className="text-sm text-[var(--chat-ink-soft)]">Chưa có bình luận nào.</p>
          ) : (
            (comments.data ?? []).map((c) => (
              <div key={c.id} className="flex items-start gap-2">
                <Avatar name={c.author.displayName} avatarKey={c.author.avatarKey} size={30} />
                <div className="min-w-0 flex-1 rounded-2xl bg-[var(--chat-bg)] px-3 py-2">
                  <p className="text-sm">
                    <strong>{c.author.displayName}</strong>{" "}
                    <span className="text-xs text-[var(--chat-ink-soft)]">{timeAgo(c.createdAt)}</span>
                  </p>
                  <p className="whitespace-pre-wrap text-sm">{c.body}</p>
                </div>
                {myUserId === c.author.userId && (
                  <button
                    type="button"
                    aria-label="Xoá bình luận"
                    className="px-1 text-xs text-[var(--chat-ink-soft)]"
                    onClick={() => delComment.mutate({ id: c.id })}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!comment.trim()) return;
              addComment.mutate({ postId: post.id, body: comment.trim() });
            }}
          >
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Viết bình luận…"
              maxLength={1000}
              className="flex-1 rounded-full border border-[var(--chat-line)] bg-[var(--chat-bg)] px-4 py-2 text-sm outline-none focus:border-[var(--chat-accent)]"
            />
            <Button type="submit" className="rounded-full" disabled={addComment.isPending || !comment.trim()}>
              Gửi
            </Button>
          </form>
        </div>
      )}
    </article>
  );
}
