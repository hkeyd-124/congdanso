import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/_core/trpc";
import { useAuth } from "@/_core/useAuth";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { GameFrame } from "@/components/GameFrame";
import { shortTime } from "@shared/chat";
import { AppHeader } from "@/components/AppHeader";

type Found = {
  userId: string;
  displayName: string;
  username: string;
  publicId: string;
  avatarKey: string | null;
};

type Filter = "all" | "dm" | "group";

// The Nhắn tin home, laid out like the reference screens:
// header → tabs → search (ID or name) → results → friends → filter + create
// group → conversation list.
export default function ChatHome() {
  const { logout } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const profile = trpc.profile.me.useQuery();
  const threads = trpc.chat.list.useQuery();
  const contacts = trpc.contacts.list.useQuery();

  const [tab, setTab] = useState<"chat" | "homework">("chat");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showGroup, setShowGroup] = useState(false);

  // Create-group modal state
  const [groupName, setGroupName] = useState("");
  const [groupPick, setGroupPick] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [groupError, setGroupError] = useState<string | null>(null);

  const trimmed = query.trim();
  const isId = /^[0-9]{5}$/.test(trimmed);

  const byId = trpc.profile.byPublicId.useQuery(
    { publicId: trimmed },
    { enabled: isId, retry: false },
  );
  const byName = trpc.profile.search.useQuery(
    { query: trimmed, limit: 20 },
    { enabled: trimmed.length > 0 && !isId },
  );
  const groupSearchQ = trpc.profile.search.useQuery(
    { query: groupSearch.trim(), limit: 10 },
    { enabled: groupSearch.trim().length > 0 },
  );

  const openDm = trpc.chat.openDm.useMutation({
    onSuccess: (r) => navigate(`/nhan-tin/chat/${r.conversationId}`),
  });
  const addContact = trpc.contacts.add.useMutation({
    onSuccess: () => utils.contacts.list.invalidate(),
  });
  const removeContact = trpc.contacts.remove.useMutation({
    onSuccess: () => utils.contacts.list.invalidate(),
  });
  const createGroup = trpc.chat.createGroup.useMutation({
    onSuccess: (id) => {
      setShowGroup(false);
      navigate(`/nhan-tin/chat/${id}`);
    },
    onError: (e) => setGroupError(e.message),
  });

  const themeId = profile.data?.theme ?? "hong";
  const contactIds = useMemo(
    () => new Set((contacts.data ?? []).map((c) => c.userId)),
    [contacts.data],
  );

  const visibleThreads = useMemo(() => {
    const list = threads.data ?? [];
    if (filter === "all") return list;
    return list.filter((t) => t.kind === filter);
  }, [threads.data, filter]);

  const idResult: Found | null = byId.data ?? null;
  const idError =
    isId && byId.error
      ? byId.error.message
      : isId && byId.isSuccess && !byId.data
        ? "Không tìm thấy bạn nào có ID này."
        : null;

  function togglePick(userId: string) {
    setGroupPick((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  function openGroupModal() {
    setGroupName("");
    setGroupPick([]);
    setGroupSearch("");
    setGroupError(null);
    setShowGroup(true);
  }

  return (
    <ChatShell themeId={themeId}>
      <AppHeader title="Nhắn tin" />
      <div
        className={
          tab === "homework"
            ? "mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-hidden px-0 pb-0 pt-0 sm:px-6 sm:pb-4 sm:pt-5 [@media(max-height:700px)]:pb-2 [@media(max-height:700px)]:pt-2"
            : "mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-4 pb-12 pt-5 sm:px-6"
        }
      >
        {/* Header */}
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
              style={{ background: "linear-gradient(135deg, #FF7EB3, #FF5E85)" }}
              aria-hidden="true"
            >
              💬
            </span>
            <div>
              <h1 className="font-display text-2xl font-extrabold leading-tight">Tin nhắn</h1>
              {profile.data && (
                <p className="text-xs text-[var(--chat-ink-soft)]">
                  {profile.data.displayName} · ID {profile.data.publicId}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Link to="/nhan-tin/ho-so">
              <a
                aria-label="Hồ sơ của em"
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
              ↩
            </button>
          </div>
        </header>

        {/* Tabs */}
        <div
          className={
            tab === "homework"
              ? "mx-4 mb-2 flex rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] p-1 sm:mx-0 sm:mb-4 [@media(max-height:700px)]:mb-2"
              : "mb-4 flex rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] p-1"
          }
        >
          <button
            type="button"
            onClick={() => setTab("chat")}
            className="flex flex-1 items-center justify-center gap-2 rounded-full py-2 text-sm font-semibold transition-colors"
            style={
              tab === "chat"
                ? { backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }
                : { color: "var(--chat-ink-soft)" }
            }
          >
            💬 Tin nhắn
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
            title="Bài tập — Nhắn tin lễ phép"
            src="/nhan-tin-bai-tap/index.html"
          />
        ) : (
          <>
            {/* Search */}
            <div className="mb-3 flex items-center gap-2 rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] px-4 py-2.5">
              <span className="text-[var(--chat-ink-soft)]" aria-hidden="true">
                🔍
              </span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bằng ID (5 số) hoặc tên..."
                inputMode="text"
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--chat-ink-soft)]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Xoá ô tìm kiếm"
                  onClick={() => setQuery("")}
                  className="text-[var(--chat-ink-soft)]"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Search results */}
            {isId && (
              <section className="mb-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--chat-ink-soft)]">
                  Kết quả theo ID
                </p>
                {byId.isFetching && (
                  <p className="text-sm text-[var(--chat-ink-soft)]">Đang tìm…</p>
                )}
                {idError && <p className="text-sm text-destructive">{idError}</p>}
                {idResult && (
                  <div className="flex items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-3">
                    <Avatar name={idResult.displayName} avatarKey={idResult.avatarKey} size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{idResult.displayName}</p>
                      <p className="truncate text-xs text-[var(--chat-ink-soft)]">
                        @{idResult.username} · ID {idResult.publicId}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {contactIds.has(idResult.userId) ? (
                        <button
                          type="button"
                          onClick={() => removeContact.mutate({ contactUserId: idResult.userId })}
                          className="rounded-full border border-[var(--chat-line)] px-3 py-1.5 text-xs font-semibold text-[var(--chat-ink-soft)]"
                        >
                          Huỷ kết bạn
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addContact.mutate({ contactUserId: idResult.userId })}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: "var(--chat-accent)", color: "var(--chat-accent)" }}
                        >
                          + Kết bạn
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDm.mutate({ userId: idResult.userId })}
                        disabled={openDm.isPending}
                        className="rounded-full px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--chat-accent)",
                          color: "var(--chat-accent-ink)",
                        }}
                      >
                        Nhắn tin
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {trimmed.length > 0 && !isId && (
              <section className="mb-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--chat-ink-soft)]">
                  Kết quả theo tên
                </p>
                {byName.data && byName.data.length === 0 && (
                  <p className="text-sm text-[var(--chat-ink-soft)]">
                    Không tìm thấy ai tên như vậy.
                  </p>
                )}
                <div className="space-y-2">
                  {byName.data?.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-3"
                    >
                      <Avatar name={p.displayName} avatarKey={p.avatarKey} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{p.displayName}</p>
                        <p className="truncate text-xs text-[var(--chat-ink-soft)]">
                          @{p.username} · ID {p.publicId}
                        </p>
                      </div>
                      {!contactIds.has(p.userId) && (
                        <button
                          type="button"
                          onClick={() => addContact.mutate({ contactUserId: p.userId })}
                          className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: "var(--chat-accent)", color: "var(--chat-accent)" }}
                        >
                          + Kết bạn
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDm.mutate({ userId: p.userId })}
                        className="rounded-full px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--chat-accent)",
                          color: "var(--chat-accent-ink)",
                        }}
                      >
                        Nhắn tin
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Friends */}
            <section className="mb-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Bạn bè</h2>
                <span className="text-xs text-[var(--chat-ink-soft)]">
                  {contacts.data?.length ?? 0} người
                </span>
              </div>
              {contacts.data && contacts.data.length === 0 && (
                <p className="text-sm text-[var(--chat-ink-soft)]">
                  Chưa có bạn nào — tìm bằng ID 5 số ở ô phía trên rồi bấm “+ Kết bạn”.
                </p>
              )}
              <div className="flex gap-4 overflow-x-auto pb-1">
                {contacts.data?.map((c) => (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => openDm.mutate({ userId: c.userId })}
                    className="flex w-16 shrink-0 flex-col items-center gap-1"
                  >
                    <Avatar name={c.displayName} avatarKey={c.avatarKey} size={48} />
                    <span className="w-full truncate text-center text-xs">{c.displayName}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Filter + create group */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex gap-2">
                {(
                  [
                    ["all", "Tất cả"],
                    ["dm", "1:1"],
                    ["group", "Nhóm"],
                  ] as [Filter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className="rounded-full border px-3 py-1.5 text-xs font-semibold"
                    style={
                      filter === id
                        ? {
                            backgroundColor: "var(--chat-accent)",
                            borderColor: "var(--chat-accent)",
                            color: "var(--chat-accent-ink)",
                          }
                        : {
                            backgroundColor: "var(--chat-surface)",
                            borderColor: "var(--chat-line)",
                            color: "var(--chat-ink-soft)",
                          }
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={openGroupModal}
                className="rounded-full px-3 py-1.5 text-xs font-semibold"
                style={{ backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }}
              >
                + Tạo nhóm
              </button>
            </div>

            {/* Conversations */}
            {threads.isLoading && (
              <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải…</p>
            )}
            {threads.data && visibleThreads.length === 0 && (
              <div className="rounded-3xl border border-dashed border-[var(--chat-line)] bg-[var(--chat-surface)] px-6 py-12 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--chat-bg)] text-2xl">
                  👋
                </div>
                <p className="font-display text-lg font-bold">Chưa có cuộc trò chuyện nào</p>
                <p className="mt-1 text-sm text-[var(--chat-ink-soft)]">
                  {filter === "group"
                    ? "Bạn chưa ở trong nhóm nào. Bấm “+ Tạo nhóm” để bắt đầu."
                    : "Tìm ai đó bằng ID 5 số ở ô phía trên, rồi bấm “Nhắn tin”."}
                </p>
              </div>
            )}
            <div className="space-y-3">
              {visibleThreads.map((t) => {
                const name =
                  t.kind === "dm" ? (t.peer?.displayName ?? "Bạn") : (t.title ?? "Nhóm");
                const avatarKey = t.kind === "dm" ? t.peer?.avatarKey : null;
                return (
                  <Link key={t.id} to={`/nhan-tin/chat/${t.id}`}>
                    <a className="flex items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:border-[var(--chat-accent)]">
                      <Avatar name={name} avatarKey={avatarKey} size={44} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-semibold">{name}</p>
                          {t.kind === "group" && (
                            <span className="rounded-full bg-[var(--chat-bg)] px-2 py-0.5 text-[11px] text-[var(--chat-ink-soft)]">
                              {t.memberCount} người
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm text-[var(--chat-ink-soft)]">
                          {t.lastMessage
                            ? `${t.lastMessage.senderName}: ${t.lastMessage.body}`
                            : "Chưa có tin nhắn"}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {t.lastMessage && (
                          <span className="text-[11px] text-[var(--chat-ink-soft)]">
                            {shortTime(t.lastMessage.createdAt)}
                          </span>
                        )}
                        {t.unreadCount > 0 && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: "var(--chat-accent)",
                              color: "var(--chat-accent-ink)",
                            }}
                          >
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </a>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Create-group modal */}
      {showGroup && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo nhóm mới"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--chat-surface)] p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Tạo nhóm mới</h2>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setShowGroup(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--chat-ink-soft)] hover:bg-[var(--chat-bg)]"
              >
                ✕
              </button>
            </div>

            <label className="mb-1 block text-sm font-semibold" htmlFor="groupName">
              Tên nhóm
            </label>
            <input
              id="groupName"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="vd: Nhóm học Toán"
              maxLength={60}
              className="mb-4 w-full rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-4 py-2.5 text-base outline-none"
            />

            <p className="mb-2 text-sm font-semibold">Chọn nhanh từ bạn bè</p>
            {contacts.data && contacts.data.length === 0 && (
              <p className="mb-3 text-sm text-[var(--chat-ink-soft)]">
                Chưa có bạn nào — hãy kết bạn trước, hoặc thêm bằng ID ở dưới.
              </p>
            )}
            <div className="mb-4 flex flex-wrap gap-2">
              {contacts.data?.map((c) => {
                const on = groupPick.includes(c.userId);
                return (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => togglePick(c.userId)}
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
                    <Avatar name={c.displayName} avatarKey={c.avatarKey} size={24} />
                    {c.displayName}
                  </button>
                );
              })}
            </div>

            <p className="mb-1 text-sm font-semibold">Hoặc thêm bằng ID / tên</p>
            <input
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Tìm bằng ID hoặc tên..."
              className="mb-2 w-full rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-bg)] px-4 py-2.5 text-base outline-none"
            />
            <div className="mb-4 max-h-40 space-y-2 overflow-y-auto">
              {groupSearchQ.data?.map((p) => {
                const on = groupPick.includes(p.userId);
                return (
                  <button
                    key={p.userId}
                    type="button"
                    onClick={() => togglePick(p.userId)}
                    className="flex w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left text-sm"
                    style={
                      on
                        ? {
                            borderColor: "var(--chat-accent)",
                            backgroundColor: "var(--chat-bg)",
                          }
                        : { borderColor: "var(--chat-line)" }
                    }
                  >
                    <Avatar name={p.displayName} avatarKey={p.avatarKey} size={28} />
                    <span className="min-w-0 flex-1 truncate">{p.displayName}</span>
                    <span className="text-xs text-[var(--chat-ink-soft)]">ID {p.publicId}</span>
                    <span className="text-xs font-semibold">{on ? "✓" : "+"}</span>
                  </button>
                );
              })}
            </div>

            {groupError && <p className="mb-2 text-sm text-destructive">{groupError}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGroup(false)}
                className="rounded-full border border-[var(--chat-line)] px-4 py-2 text-sm font-semibold"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={!groupName.trim() || createGroup.isPending}
                onClick={() =>
                  createGroup.mutate({ title: groupName.trim(), memberIds: groupPick })
                }
                className="rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ backgroundColor: "var(--chat-accent)", color: "var(--chat-accent-ink)" }}
              >
                {createGroup.isPending ? "Đang tạo…" : "Tạo nhóm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ChatShell>
  );
}
