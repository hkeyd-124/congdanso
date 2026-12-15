import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useRoute } from "wouter";
import { trpc } from "@/_core/trpc";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHAT_THEMES, shortTime } from "@shared/chat";

// One chat room: a 1-1 thread or a group. Polls for new messages every 3s
// (there is no WebSocket capability on this platform — see AGENT.md).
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
      utils.chat.messages.invalidate({ id });
      utils.chat.list.invalidate();
    },
  });
  const markRead = trpc.chat.markRead.useMutation();
  const setTheme = trpc.chat.setTheme.useMutation({
    onSuccess: () => utils.chat.get.invalidate({ id }),
  });

  const [text, setText] = useState("");
  const [showThemes, setShowThemes] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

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

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    await send.mutateAsync({ id, body });
  }

  const themeId = conv.data?.theme ?? profile.data?.theme ?? "hong";
  const title =
    conv.data?.kind === "dm"
      ? (conv.data.members.find((m) => m.userId !== profile.data?.userId)?.displayName ?? "Bạn")
      : (conv.data?.title ?? "Nhóm");

  return (
    <ChatShell themeId={themeId}>
      <header className="flex items-center gap-3 border-b border-[var(--chat-line)] bg-[var(--chat-surface)] px-4 py-3">
        <Link to="/nhan-tin">
          <a className="rounded-full px-2 py-1 text-sm font-semibold text-[var(--chat-accent)]">←</a>
        </Link>
        <Avatar name={title} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{title}</p>
          {conv.data?.kind === "group" && (
            <p className="text-xs text-[var(--chat-ink-soft)]">{conv.data.members.length} người</p>
          )}
        </div>
        <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setShowThemes((v) => !v)}>
          🎨 Màu
        </Button>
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

      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages.isLoading && <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải tin nhắn…</p>}
        {messages.data && messages.data.length === 0 && (
          <p className="py-10 text-center text-sm text-[var(--chat-ink-soft)]">
            Chưa có tin nhắn nào — hãy gửi lời chào đầu tiên nhé!
          </p>
        )}
        {messages.data?.map((m) => {
          const mine = m.senderId === profile.data?.userId;
          return (
            <div key={m.id} className={`flex gap-2 ${mine ? "justify-end" : "justify-start"}`}>
              {!mine && <Avatar name={m.senderName} avatarKey={m.senderAvatarKey} size={30} />}
              <div className={`max-w-[78%] ${mine ? "items-end" : "items-start"} flex flex-col`}>
                {!mine && conv.data?.kind === "group" && (
                  <span className="mb-0.5 text-[11px] text-[var(--chat-ink-soft)]">{m.senderName}</span>
                )}
                <div
                  className="rounded-2xl px-3 py-2 text-sm"
                  style={{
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
        onSubmit={onSubmit}
        className="flex items-center gap-2 border-t border-[var(--chat-line)] bg-[var(--chat-surface)] px-3 py-3"
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nhập tin nhắn…"
          maxLength={5000}
          className="rounded-full"
        />
        <Button type="submit" className="rounded-full" disabled={send.isPending || !text.trim()}>
          Gửi
        </Button>
      </form>
    </ChatShell>
  );
}
