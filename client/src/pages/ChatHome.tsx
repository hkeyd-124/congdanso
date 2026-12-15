import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { trpc } from "@/_core/trpc";
import { useAuth } from "@/_core/useAuth";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shortTime } from "@shared/chat";

// The Nhắn tin home: my threads (1-1 + groups), my contacts, and the ways to
// find someone (5-digit code, name search) or start a group.
export default function ChatHome() {
  const { logout } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const profile = trpc.profile.me.useQuery();
  const threads = trpc.chat.list.useQuery();
  const contacts = trpc.contacts.list.useQuery();
  const unread = trpc.chat.unread.useQuery();

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [found, setFound] = useState<null | {
    userId: string;
    displayName: string;
    username: string;
    publicId: string;
    avatarKey: string | null;
  }>(null);
  const [search, setSearch] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupPick, setGroupPick] = useState<string[]>([]);
  const [showGroup, setShowGroup] = useState(false);

  const lookup = trpc.profile.byPublicId.useQuery(
    { publicId: code },
    { enabled: false, retry: false },
  );
  const searchQ = trpc.profile.search.useQuery(
    { query: search.trim(), limit: 20 },
    { enabled: search.trim().length > 0 },
  );
  const openDm = trpc.chat.openDm.useMutation({
    onSuccess: (r) => navigate(`/nhan-tin/chat/${r.conversationId}`),
  });
  const addContact = trpc.contacts.add.useMutation({
    onSuccess: () => utils.contacts.list.invalidate(),
  });
  const createGroup = trpc.chat.createGroup.useMutation({
    onSuccess: (id) => navigate(`/nhan-tin/chat/${id}`),
  });

  const themeId = profile.data?.theme ?? "hong";

  async function onLookup() {
    setCodeError(null);
    setFound(null);
    if (!/^[0-9]{5}$/.test(code.trim())) {
      setCodeError("Mã phải gồm đúng 5 chữ số.");
      return;
    }
    try {
      const r = await lookup.refetch();
      if (r.data) setFound(r.data);
      else setCodeError(r.error?.message ?? "Không tìm thấy bạn nào có mã này.");
    } catch (e) {
      setCodeError(e instanceof Error ? e.message : "Không tìm thấy bạn nào có mã này.");
    }
  }

  const contactIds = useMemo(() => new Set((contacts.data ?? []).map((c) => c.userId)), [contacts.data]);

  return (
    <ChatShell themeId={themeId}>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-y-auto px-4 pb-10 pt-5 sm:px-6">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/">
              <a className="rounded-full px-2 py-1 text-sm font-semibold text-[var(--chat-accent)]">← Menu</a>
            </Link>
            <h1 className="font-display text-2xl font-extrabold">Nhắn tin</h1>
          </div>
          <div className="flex items-center gap-2">
            {profile.data && (
              <Link to="/nhan-tin/ho-so">
                <a className="flex items-center gap-2 rounded-full border border-[var(--chat-line)] bg-[var(--chat-surface)] px-2 py-1">
                  <Avatar name={profile.data.displayName} avatarKey={profile.data.avatarKey} size={28} />
                  <span className="hidden text-sm font-semibold sm:inline">{profile.data.displayName}</span>
                </a>
              </Link>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              onClick={async () => {
                await logout();
                navigate("/nhan-tin/dang-nhap");
              }}
            >
              Đăng xuất
            </Button>
          </div>
        </header>

        {profile.data && (
          <div className="mb-5 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
            <p className="text-sm text-[var(--chat-ink-soft)]">Mã kết bạn của em</p>
            <p className="font-display text-3xl font-extrabold tracking-widest text-[var(--chat-accent)]">
              {profile.data.publicId}
            </p>
            <p className="mt-1 text-xs text-[var(--chat-ink-soft)]">
              Đưa mã này cho bạn bè để bạn ấy tìm thấy em.
            </p>
          </div>
        )}

        {/* Threads */}
        <section className="mb-6">
          <h2 className="mb-2 font-display text-lg font-bold">Cuộc trò chuyện</h2>
          {threads.isLoading && <p className="text-sm text-[var(--chat-ink-soft)]">Đang tải…</p>}
          {threads.data && threads.data.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[var(--chat-line)] bg-[var(--chat-surface)] p-6 text-center">
              <p className="font-semibold">Chưa có cuộc trò chuyện nào</p>
              <p className="mt-1 text-sm text-[var(--chat-ink-soft)]">
                Tìm bạn bằng mã 5 số ở dưới rồi bấm “Nhắn tin” để bắt đầu.
              </p>
            </div>
          )}
          <div className="space-y-2">
            {threads.data?.map((t) => {
              const name = t.kind === "dm" ? (t.peer?.displayName ?? "Bạn") : (t.title ?? "Nhóm");
              const avatarKey = t.kind === "dm" ? t.peer?.avatarKey : null;
              return (
                <Link key={t.id} to={`/nhan-tin/chat/${t.id}`}>
                  <a className="flex items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-3 transition-colors hover:border-[var(--chat-accent)]">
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
                        {t.lastMessage ? `${t.lastMessage.senderName}: ${t.lastMessage.body}` : "Chưa có tin nhắn"}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      {t.lastMessage && (
                        <span className="text-[11px] text-[var(--chat-ink-soft)]">
                          {shortTime(t.lastMessage.createdAt)}
                        </span>
                      )}
                      {t.unreadCount > 0 && (
                        <span className="rounded-full bg-[var(--chat-accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--chat-accent-ink)]">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                  </a>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Find by 5-digit code */}
        <section className="mb-6 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
          <h2 className="mb-2 font-display text-lg font-bold">Tìm bạn bằng mã 5 số</h2>
          <div className="flex gap-2">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
              placeholder="vd: 04217"
              inputMode="numeric"
              maxLength={5}
              className="max-w-[160px] rounded-full text-center tracking-widest"
            />
            <Button className="rounded-full" onClick={onLookup} disabled={lookup.isFetching}>
              Tìm
            </Button>
          </div>
          {codeError && <p className="mt-2 text-sm text-destructive">{codeError}</p>}
          {found && (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-[var(--chat-bg)] p-3">
              <Avatar name={found.displayName} avatarKey={found.avatarKey} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{found.displayName}</p>
                <p className="text-xs text-[var(--chat-ink-soft)]">@{found.username}</p>
              </div>
              <Button
                size="sm"
                className="rounded-full"
                onClick={() => openDm.mutate({ userId: found.userId })}
                disabled={openDm.isPending}
              >
                Nhắn tin
              </Button>
              {!contactIds.has(found.userId) && (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => addContact.mutate({ contactUserId: found.userId })}
                >
                  Lưu
                </Button>
              )}
            </div>
          )}
        </section>

        {/* Search by name */}
        <section className="mb-6 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
          <h2 className="mb-2 font-display text-lg font-bold">Tìm theo tên</h2>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Gõ tên bạn…"
            className="rounded-full"
          />
          {searchQ.data && searchQ.data.length === 0 && (
            <p className="mt-2 text-sm text-[var(--chat-ink-soft)]">Không tìm thấy ai tên như vậy.</p>
          )}
          <div className="mt-2 space-y-2">
            {searchQ.data?.map((p) => (
              <div key={p.userId} className="flex items-center gap-3 rounded-xl bg-[var(--chat-bg)] p-2">
                <Avatar name={p.displayName} avatarKey={p.avatarKey} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.displayName}</p>
                  <p className="text-xs text-[var(--chat-ink-soft)]">@{p.username}</p>
                </div>
                <Button size="sm" className="rounded-full" onClick={() => openDm.mutate({ userId: p.userId })}>
                  Nhắn tin
                </Button>
              </div>
            ))}
          </div>
        </section>

        {/* Contacts */}
        <section className="mb-6">
          <h2 className="mb-2 font-display text-lg font-bold">Liên hệ của em</h2>
          {contacts.data && contacts.data.length === 0 && (
            <p className="text-sm text-[var(--chat-ink-soft)]">
              Chưa có liên hệ nào — tìm bạn bằng mã 5 số rồi bấm “Lưu”.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {contacts.data?.map((c) => (
              <div
                key={c.userId}
                className="flex items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-3"
              >
                <Avatar name={c.displayName} avatarKey={c.avatarKey} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.displayName}</p>
                  <p className="text-xs text-[var(--chat-ink-soft)]">@{c.username}</p>
                </div>
                <Button size="sm" className="rounded-full" onClick={() => openDm.mutate({ userId: c.userId })}>
                  Nhắn tin
                </Button>
              </div>
            ))}
          </div>
        </section>

        {/* New group */}
        <section className="rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Tạo nhóm mới</h2>
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => setShowGroup((v) => !v)}>
              {showGroup ? "Đóng" : "Tạo nhóm"}
            </Button>
          </div>
          {showGroup && (
            <div className="mt-3 space-y-3">
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Tên nhóm, vd: Nhóm 5A"
                maxLength={60}
                className="rounded-full"
              />
              <p className="text-sm text-[var(--chat-ink-soft)]">Chọn bạn để thêm vào nhóm:</p>
              <div className="flex flex-wrap gap-2">
                {contacts.data?.map((c) => {
                  const on = groupPick.includes(c.userId);
                  return (
                    <button
                      key={c.userId}
                      type="button"
                      onClick={() =>
                        setGroupPick((prev) =>
                          on ? prev.filter((id) => id !== c.userId) : [...prev, c.userId],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-sm ${
                        on
                          ? "border-[var(--chat-accent)] bg-[var(--chat-accent)] text-[var(--chat-accent-ink)]"
                          : "border-[var(--chat-line)]"
                      }`}
                    >
                      {c.displayName}
                    </button>
                  );
                })}
                {contacts.data?.length === 0 && (
                  <p className="text-sm text-[var(--chat-ink-soft)]">Hãy lưu liên hệ trước đã.</p>
                )}
              </div>
              <Button
                className="rounded-full"
                disabled={!groupName.trim() || createGroup.isPending}
                onClick={() => createGroup.mutate({ title: groupName.trim(), memberIds: groupPick })}
              >
                Tạo nhóm
              </Button>
            </div>
          )}
        </section>

        {unread.data ? (
          <p className="mt-6 text-center text-sm text-[var(--chat-ink-soft)]">
            Em có {unread.data} tin nhắn chưa đọc.
          </p>
        ) : null}
      </div>
    </ChatShell>
  );
}
