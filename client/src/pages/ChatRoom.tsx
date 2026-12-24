import { useEffect, useRef, useState, type FormEvent, type TouchEvent } from "react";
import { Link, useRoute } from "wouter";
import { trpc } from "@/_core/trpc";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHAT_THEMES, shortTime } from "@shared/chat";

// One chat room: a 1-1 thread or a group. Polls for new messages every 3s
// (there is no WebSocket capability on this platform — see AGENT.md).
// Swipe a message you sent to the left to reveal a trash button and delete it.
export default function ChatRoom() {
  const [, params] = useRoute("/nhan-tin/chat/:id");
  const id = params?.id ?? "";
  const utils = trpc.useUtils();

  const profile = trpc.profile.me.useQuery();
  const conv = trpc.chat.get.useQuery({ id }, { enabled: Boolean(id) });
  const messages = trpc.chat.messages.useQuery(
    { id, limit: 100 },
    { enabled: Boolean(id), refetchInterval: 3000 },
  );
  const send = trpc.chat.send.useMutation({
    onSuccess: () => {
      void utils.chat.messages.invalidate({ id });
      void utils.chat.list.invalidate();
    },
  });
  const uploadUrl = trpc.files.uploadUrl.useMutation();
  const commitUpload = trpc.files.commit.useMutation();
  const del = trpc.chat.deleteMessage.useMutation({
    onSuccess: () => {
      void utils.chat.messages.invalidate({ id });
      void utils.chat.list.invalidate();
    },
  });
  const markRead = trpc.chat.markRead.useMutation();
  const setTheme = trpc.chat.setTheme.useMutation({
    onSuccess: () => utils.chat.get.invalidate({ id }),
  });
  const addMembers = trpc.chat.addMembers.useMutation({
    onSuccess: () => {
      void utils.chat.get.invalidate({ id });
      void utils.chat.list.invalidate();
    },
  });
  const contacts = trpc.contacts.list.useQuery();

  const [text, setText] = useState("");
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [showThemes, setShowThemes] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberPick, setMemberPick] = useState<string[]>([]);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [dragX, setDragX] = useState<Record<string, number>>({});
  const touchStart = useRef<{ id: string; x: number; y: number } | null>(null);
  // Latest drag offset, kept in a ref so touchend reads the value the last
  // touchmove wrote (state in the closure would still be the pre-drag one).
  const dragRef = useRef<Record<string, number>>({});
  const bottomRef = useRef<HTMLDivElement>(null);

  const memberSearchQ = trpc.profile.search.useQuery(
    { query: memberSearch.trim(), limit: 10 },
    { enabled: memberSearch.trim().length > 0 },
  );
  const memberIdQuery = memberSearch.trim();
  const memberIsId = /^[0-9]{5}$/.test(memberIdQuery);
  const memberById = trpc.profile.byPublicId.useQuery(
    { publicId: memberIdQuery },
    { enabled: memberIsId, retry: false },
  );

  // Mark the thread read whenever new messages arrive while it is open.
  useEffect(() => {
    if (messages.data && messages.data.length > 0) {
      markRead.mutate({ id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.data?.length, id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.data?.length]);

  async function onPickImage(file: File) {
    setUploadError(null);
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      setUploadError("Chỉ hỗ trợ ảnh PNG, JPEG, GIF hoặc WebP.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Ảnh không được vượt quá 10 MB.");
      return;
    }
    setUploadingImage(true);
    try {
      const { key, uploadUrl: signedUrl } = await uploadUrl.mutateAsync({
        name: file.name || "message-image",
        contentType: file.type as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
      });
      const response = await fetch(signedUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      if (!response.ok) throw new Error(`R2 từ chối tải ảnh (HTTP ${response.status}).`);
      await commitUpload.mutateAsync({ key, name: file.name || "message-image" });
      setImageKey(key);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Không tải được ảnh.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = text.trim();
    if (!body && !imageKey) return;
    await send.mutateAsync({ id, body, imageKey });
    setText("");
    setImageKey(null);
    setUploadError(null);
  }

  const themeId = conv.data?.theme ?? profile.data?.theme ?? "hong";
  const title =
    conv.data?.kind === "dm"
      ? (conv.data.members.find((m) => m.userId !== profile.data?.userId)?.displayName ?? "Bạn")
      : (conv.data?.title ?? "Nhóm");

  const memberIds = new Set((conv.data?.members ?? []).map((m) => m.userId));
  const candidates = (contacts.data ?? []).filter((c) => !memberIds.has(c.userId));

  function onTouchStart(mid: string, e: TouchEvent<HTMLDivElement>) {
    const t = e.touches[0];
    touchStart.current = { id: mid, x: t.clientX, y: t.clientY };
  }

  function onTouchMove(mid: string, e: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    if (!start || start.id !== mid) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx)) return; // vertical scroll wins
    const base = openSwipeId === mid ? -72 : 0;
    const next = Math.max(-72, Math.min(0, base + dx));
    dragRef.current[mid] = next;
    setDragX((prev) => ({ ...prev, [mid]: next }));
  }

  function onTouchEnd(mid: string) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || start.id !== mid) return;
    const x = dragRef.current[mid] ?? (openSwipeId === mid ? -72 : 0);
    setOpenSwipeId(x < -36 ? mid : null);
    delete dragRef.current[mid];
    setDragX((prev) => {
      const copy = { ...prev };
      delete copy[mid];
      return copy;
    });
  }

  return (
    <ChatShell themeId={themeId}>
      <header className="flex items-center gap-3 border-b border-[var(--chat-line)] bg-[var(--chat-surface)] px-4 py-3">
        <Link to="/nhan-tin">
          <a
            aria-label="Quay lại"
            className="flex h-9 w-9 items-center justify-center rounded-full text-lg font-semibold text-[var(--chat-accent)] hover:bg-[var(--chat-bg)]"
          >
            ←
          </a>
        </Link>
        <Avatar name={title} size={38} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{title}</p>
          {conv.data?.kind === "group" && (
            <p className="text-xs text-[var(--chat-ink-soft)]">
              {conv.data.members.length} thành viên
            </p>
          )}
        </div>
        {conv.data?.kind === "group" && (
          <button
            type="button"
            aria-label="Thêm thành viên"
            onClick={() => {
              setShowMembers((v) => !v);
              setShowThemes(false);
              setMemberPick([]);
              setMemberSearch("");
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-[var(--chat-bg)]"
          >
            👤+
          </button>
        )}
        <button
          type="button"
          aria-label="Đổi màu chủ đề"
          onClick={() => {
            setShowThemes((v) => !v);
            setShowMembers(false);
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-[var(--chat-bg)]"
        >
          🎨
        </button>
      </header>

      {showThemes && (
        <div className="flex flex-wrap gap-2 border-b border-[var(--chat-line)] bg-[var(--chat-surface)] px-4 py-3">
          {CHAT_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTheme.mutate({ id, theme: t.id });
                setShowThemes(false);
              }}
              className="flex items-center gap-2 rounded-full border px-3 py-1 text-sm"
              style={{
                borderColor: t.accent,
                backgroundColor: t.id === themeId ? t.accent : "transparent",
                color: t.id === themeId ? t.accentInk : "var(--chat-ink)",
              }}
            >
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: t.accent }} />
              {t.label}
            </button>
          ))}
        </div>
      )}

      {showMembers && conv.data?.kind === "group" && (
        <div className="border-b border-[var(--chat-line)] bg-[var(--chat-surface)] px-4 py-3">
          <p className="mb-2 text-sm font-semibold">Thêm thành viên vào nhóm</p>
          <div className="mb-2 flex flex-wrap gap-2">
            {candidates.map((c) => {
              const on = memberPick.includes(c.userId);
              return (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() =>
                    setMemberPick((prev) =>
                      on ? prev.filter((x) => x !== c.userId) : [...prev, c.userId],
                    )
                  }
                  className="flex items-center gap-2 rounded-full border px-2 py-1 text-sm"
                  style={
                    on
                      ? {
                          borderColor: "var(--chat-accent)",
                          backgroundColor: "var(--chat-accent)",
                          color: "var(--chat-accent-ink)",
                        }
                      : { borderColor: "var(--chat-line)" }
                  }
                >
                  <Avatar name={c.displayName} avatarKey={c.avatarKey} size={22} />
                  {c.displayName}
                </button>
              );
            })}
            {candidates.length === 0 && (
              <p className="text-sm text-[var(--chat-ink-soft)]">
                Mọi bạn bè đã ở trong nhóm này.
              </p>
            )}
          </div>
          <Input
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Nhập ID 5 số hoặc tên để thêm..."
            inputMode="text"
            className="mb-2 rounded-full"
          />
          {memberIsId && (
            <div className="mb-2">
              {memberById.isFetching && (
                <p className="text-sm text-[var(--chat-ink-soft)]">Đang tìm…</p>
              )}
              {memberById.error && (
                <p className="text-sm text-destructive">{memberById.error.message}</p>
              )}
              {memberById.data && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--chat-line)] px-2 py-1.5 text-sm">
                  <Avatar name={memberById.data.displayName} avatarKey={memberById.data.avatarKey} size={26} />
                  <span className="min-w-0 flex-1 truncate">{memberById.data.displayName}</span>
                  <span className="text-xs text-[var(--chat-ink-soft)]">ID {memberById.data.publicId}</span>
                  {memberIds.has(memberById.data.userId) ? (
                    <span className="text-xs text-[var(--chat-ink-soft)]">Đã ở trong nhóm</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        addMembers.mutate({ id, userIds: [], publicIds: [memberById.data!.publicId] });
                        setMemberSearch("");
                      }}
                      className="rounded-full px-2 py-0.5 text-xs font-semibold"
                      style={{ backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }}
                    >
                      + Thêm
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="mb-2 space-y-1">
            {memberSearchQ.data?.map((p) => {
              const on = memberPick.includes(p.userId);
              return (
                <button
                  key={p.userId}
                  type="button"
                  onClick={() =>
                    setMemberPick((prev) =>
                      on ? prev.filter((x) => x !== p.userId) : [...prev, p.userId],
                    )
                  }
                  className="flex w-full items-center gap-2 rounded-xl border border-[var(--chat-line)] px-2 py-1.5 text-left text-sm"
                >
                  <Avatar name={p.displayName} avatarKey={p.avatarKey} size={26} />
                  <span className="min-w-0 flex-1 truncate">{p.displayName}</span>
                  <span className="text-xs text-[var(--chat-ink-soft)]">ID {p.publicId}</span>
                  <span className="text-xs font-semibold">{on ? "✓" : "+"}</span>
                </button>
              );
            })}
          </div>
          <Button
            size="sm"
            className="rounded-full"
            disabled={memberPick.length === 0 || addMembers.isPending}
            onClick={() => {
              addMembers.mutate({ id, userIds: memberPick, publicIds: [] });
              setMemberPick([]);
              setMemberSearch("");
              setShowMembers(false);
            }}
          >
            Thêm vào nhóm
          </Button>
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages.isLoading && (
          <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải tin nhắn…</p>
        )}
        {messages.data && messages.data.length === 0 && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-2 text-3xl" aria-hidden="true">
              ✨
            </div>
            <p className="font-display text-lg font-bold">Chưa có tin nhắn</p>
            <p className="mt-1 text-sm text-[var(--chat-ink-soft)]">
              Hãy gửi lời chào đầu tiên!
            </p>
          </div>
        )}
        {messages.data?.map((m) => {
          const mine = m.senderId === profile.data?.userId;
          const open = openSwipeId === m.id;
          const offset = dragX[m.id] ?? (open ? -72 : 0);
          return (
            <div
              key={m.id}
              className={`flex gap-2 ${mine ? "justify-end" : "justify-start"}`}
            >
              {!mine && <Avatar name={m.senderName} avatarKey={m.senderAvatarKey} size={30} />}
              <div
                className={`relative max-w-[78%] ${mine ? "items-end" : "items-start"} flex flex-col`}
              >
                {!mine && conv.data?.kind === "group" && (
                  <span className="mb-0.5 text-[11px] text-[var(--chat-ink-soft)]">
                    {m.senderName}
                  </span>
                )}
                <div className="relative w-full overflow-hidden rounded-2xl">
                  {mine && (
                    <button
                      type="button"
                      aria-label="Xoá tin nhắn"
                      onClick={() => {
                        setOpenSwipeId(null);
                        del.mutate({ id: m.id });
                      }}
                      className="absolute inset-y-0 right-0 flex w-[72px] items-center justify-center bg-destructive text-lg text-white"
                    >
                      🗑
                    </button>
                  )}
                  <div
                    onTouchStart={mine ? (e) => onTouchStart(m.id, e) : undefined}
                    onTouchMove={mine ? (e) => onTouchMove(m.id, e) : undefined}
                    onTouchEnd={mine ? () => onTouchEnd(m.id) : undefined}
                    onClick={() => {
                      if (openSwipeId && openSwipeId !== m.id) setOpenSwipeId(null);
                    }}
                    className="relative rounded-2xl px-3 py-2 text-sm"
                    style={{
                      transform: `translateX(${offset}px)`,
                      transition: dragX[m.id] === undefined ? "transform 0.18s ease" : "none",
                      backgroundColor: mine ? "var(--chat-bubble)" : "var(--chat-bubble-in)",
                      color: mine ? "var(--chat-accent-ink)" : "var(--chat-ink)",
                      border: mine ? "none" : "1px solid var(--chat-line)",
                    }}
                  >
                    {m.imageKey && (
                      <img
                        src={`/app-storage/${m.imageKey}`}
                        alt=""
                        className="mb-1 max-h-60 rounded-xl object-cover"
                      />
                    )}
                    {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  </div>
                </div>
                <span className="mt-0.5 text-[10px] text-[var(--chat-ink-soft)]">
                  {shortTime(m.createdAt)}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(event) => { void onSubmit(event); }}
        className="border-t border-[var(--chat-line)] bg-[var(--chat-surface)] px-3 py-3"
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onPickImage(file);
            event.currentTarget.value = "";
          }}
        />
        {imageKey && (
          <div className="mb-2 flex items-center gap-2">
            <img src={`/app-storage/${imageKey}`} alt="Ảnh đính kèm" className="h-14 w-14 rounded-lg object-cover" />
            <span className="min-w-0 flex-1 text-xs text-[var(--chat-ink-soft)]">Ảnh đã sẵn sàng</span>
            <button type="button" onClick={() => setImageKey(null)} className="px-2 text-sm" aria-label="Bỏ ảnh">✕</button>
          </div>
        )}
        {uploadError && <p role="alert" className="mb-2 text-xs text-destructive">{uploadError}</p>}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" className="shrink-0 rounded-full px-3" disabled={uploadingImage || send.isPending} onClick={() => imageInputRef.current?.click()} aria-label="Chọn ảnh">
            {uploadingImage ? "…" : "📷"}
          </Button>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Nhập tin nhắn..."
            maxLength={5000}
            className="rounded-full text-base"
          />
          <Button type="submit" className="rounded-full" disabled={send.isPending || uploadingImage || (!text.trim() && !imageKey)}>
            Gửi
          </Button>
        </div>
      </form>
    </ChatShell>
  );
}
