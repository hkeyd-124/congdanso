import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Link, useRoute } from "wouter";
import { trpc } from "@/_core/trpc";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHAT_THEMES, shortTime } from "@shared/chat";
import { AppHeader } from "@/components/AppHeader";

// One chat room: a 1-1 thread or a group. Polls for new messages every 3s
// (there is no WebSocket capability on this platform — see AGENT.md).
// Swipe a message you sent to the left to reveal a trash button and delete it.
const SWIPE_W = 84;
const UNDO_MS = 5000;

export default function ChatRoom() {
  const [, params] = useRoute("/nhan-tin/chat/:id");
  const id = params?.id ?? "";
  const utils = trpc.useUtils();

  const profile = trpc.profile.me.useQuery();
  const conv = trpc.chat.get.useQuery({ id }, { enabled: Boolean(id) });
  const messages = trpc.chat.messages.useQuery(
    { id, limit: 100 },
    { enabled: Boolean(id), refetchInterval: 1500 },
  );
  // Optimistic send: the bubble appears the moment "Gửi" is pressed, then the
  // server list replaces it. On failure the optimistic bubble is rolled back.
  const send = trpc.chat.send.useMutation({
    onMutate: async (input) => {
      const key = { id, limit: 100 };
      await utils.chat.messages.cancel(key);
      const prev = utils.chat.messages.getData(key);
      const temp = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        senderId: profile.data?.userId ?? "",
        senderName: profile.data?.displayName ?? "Bạn",
        senderAvatarKey: profile.data?.avatarKey ?? null,
        body: input.body ?? "",
        imageKey: input.imageKey ?? null,
        createdAt: new Date(),
      };
      utils.chat.messages.setData(key, (old) => [...(old ?? []), temp] as NonNullable<typeof old>);
      return { prev, key };
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.prev) utils.chat.messages.setData(ctx.key, ctx.prev);
    },
    onSettled: () => {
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
  const pointerStart = useRef<{ id: string; x: number; y: number; active: boolean } | null>(null);
  // Latest drag offset, kept in a ref so pointerup reads the value the last
  // pointermove wrote (state in the closure would still be the pre-drag one).
  const dragRef = useRef<Record<string, number>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  // Delete flow: swipe -> "Xoá" -> confirm -> 5s undo window -> real delete.
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [undo, setUndo] = useState<{ id: string; seconds: number } | null>(null);
  const pendingTimers = useRef<Record<string, number>>({});
  const delRef = useRef(del.mutate);
  delRef.current = del.mutate;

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

  // Countdown for the undo toast (one tick per second while it is visible).
  useEffect(() => {
    if (!undo) return;
    const timer = window.setInterval(() => {
      setUndo((cur) => (cur ? { ...cur, seconds: cur.seconds - 1 } : cur));
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo?.id]);

  // Leaving the room commits any delete still inside its undo window.
  useEffect(() => {
    return () => {
      for (const id of Object.keys(pendingTimers.current)) {
        window.clearTimeout(pendingTimers.current[id]);
        delRef.current({ id });
      }
      pendingTimers.current = {};
    };
  }, []);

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
    const sentText = text;
    const sentImage = imageKey;
    // Clear the composer right away so the next message can be typed at once.
    setText("");
    setImageKey(null);
    setUploadError(null);
    try {
      await send.mutateAsync({ id, body, imageKey: sentImage });
    } catch (err) {
      setText(sentText);
      setImageKey(sentImage);
      setUploadError(err instanceof Error ? err.message : "Không gửi được tin nhắn.");
    }
  }

  const themeId = conv.data?.theme ?? profile.data?.theme ?? "hong";
  const title =
    conv.data?.kind === "dm"
      ? (conv.data.members.find((m) => m.userId !== profile.data?.userId)?.displayName ?? "Bạn")
      : (conv.data?.title ?? "Nhóm");

  const memberIds = new Set((conv.data?.members ?? []).map((m) => m.userId));
  const candidates = (contacts.data ?? []).filter((c) => !memberIds.has(c.userId));

  function onPointerDown(mid: string, e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerStart.current = { id: mid, x: e.clientX, y: e.clientY, active: false };
    // Keep receiving move/up even when the finger leaves the bubble.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* older browsers: the drag still works while the finger stays on the bubble */
    }
  }

  function onPointerMove(mid: string, e: PointerEvent<HTMLDivElement>) {
    const start = pointerStart.current;
    if (!start || start.id !== mid) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.active) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        pointerStart.current = null; // vertical scroll wins
        return;
      }
      start.active = true;
    }
    const base = openSwipeId === mid ? -SWIPE_W : 0;
    const next = Math.max(-SWIPE_W, Math.min(0, base + dx));
    dragRef.current[mid] = next;
    setDragX((prev) => ({ ...prev, [mid]: next }));
  }

  function onPointerUp(mid: string) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || start.id !== mid) return;
    if (!start.active) return; // a plain tap, not a swipe
    const x = dragRef.current[mid] ?? (openSwipeId === mid ? -SWIPE_W : 0);
    setOpenSwipeId(x < -SWIPE_W / 2 ? mid : null);
    delete dragRef.current[mid];
    setDragX((prev) => {
      const copy = { ...prev };
      delete copy[mid];
      return copy;
    });
  }

  function onPointerCancel(mid: string) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || start.id !== mid) return;
    delete dragRef.current[mid];
    setDragX((prev) => {
      const copy = { ...prev };
      delete copy[mid];
      return copy;
    });
  }

  function commitDelete(id: string) {
    window.clearTimeout(pendingTimers.current[id]);
    delete pendingTimers.current[id];
    setPendingIds((prev) => prev.filter((x) => x !== id));
    setUndo((cur) => (cur?.id === id ? null : cur));
    delRef.current({ id });
  }

  function confirmDelete() {
    const id = confirmId;
    if (!id) return;
    setConfirmId(null);
    setOpenSwipeId(null);
    setPendingIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setUndo({ id, seconds: UNDO_MS / 1000 });
    pendingTimers.current[id] = window.setTimeout(() => commitDelete(id), UNDO_MS);
  }

  function undoDelete() {
    const cur = undo;
    if (!cur) return;
    window.clearTimeout(pendingTimers.current[cur.id]);
    delete pendingTimers.current[cur.id];
    setPendingIds((prev) => prev.filter((x) => x !== cur.id));
    setUndo(null);
  }

  return (
    <ChatShell themeId={themeId}>
      <AppHeader title="Nhắn tin" />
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
        {messages.data?.filter((m) => !pendingIds.includes(m.id)).map((m) => {
          const mine = m.senderId === profile.data?.userId;
          const open = openSwipeId === m.id;
          const offset = dragX[m.id] ?? (open ? -SWIPE_W : 0);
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
                        setConfirmId(m.id);
                      }}
                      className="absolute inset-y-0 right-0 flex w-[84px] items-center justify-center bg-destructive text-sm font-semibold text-white"
                    >
                      Xoá
                    </button>
                  )}
                  <div
                    onPointerDown={mine ? (e) => onPointerDown(m.id, e) : undefined}
                    onPointerMove={mine ? (e) => onPointerMove(m.id, e) : undefined}
                    onPointerUp={mine ? () => onPointerUp(m.id) : undefined}
                    onPointerCancel={mine ? () => onPointerCancel(m.id) : undefined}
                    onClick={() => {
                      if (openSwipeId && openSwipeId !== m.id) setOpenSwipeId(null);
                    }}
                    className="relative rounded-2xl px-3 py-2 text-sm"
                    style={{
                      transform: `translateX(${offset}px)`,
                      transition: dragX[m.id] === undefined ? "transform 0.18s ease" : "none",
                      touchAction: mine ? "pan-y" : undefined,
                      userSelect: dragX[m.id] === undefined ? undefined : "none",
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
            {uploadingImage ? (
              "…"
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
            )}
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
      {confirmId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa tin nhắn"
        >
          <div className="w-full max-w-xs rounded-2xl bg-[var(--chat-surface)] p-5 text-center shadow-xl">
            <p className="font-display text-lg font-bold">Xóa tin nhắn này?</p>
            <p className="mt-1 text-sm text-[var(--chat-ink-soft)]">
              Tin nhắn sẽ bị xóa với mọi người trong cuộc trò chuyện.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="flex-1 rounded-full border border-[var(--chat-line)] px-4 py-2 text-sm font-semibold"
              >
                Không
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="flex-1 rounded-full bg-destructive px-4 py-2 text-sm font-semibold text-white"
              >
                Có, xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {undo && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-[var(--chat-ink)] px-4 py-2 text-sm text-[var(--chat-surface)] shadow-lg">
            <span>Đã xóa tin nhắn</span>
            <button type="button" onClick={undoDelete} className="font-semibold underline">
              Hoàn tác ({Math.max(0, undo.seconds)})
            </button>
          </div>
        </div>
      )}
    </ChatShell>
  );
}
