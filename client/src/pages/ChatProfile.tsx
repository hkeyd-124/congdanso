import { useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { trpc } from "@/_core/trpc";
import { Avatar } from "@/components/chat/Avatar";
import { ChatShell } from "@/components/chat/ChatShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHAT_THEMES } from "@shared/chat";
import { AppHeader } from "@/components/AppHeader";

// Profile page: change display name, avatar and the default chat colour theme.
export default function ChatProfile() {
  const utils = trpc.useUtils();
  const profile = trpc.profile.me.useQuery();
  const update = trpc.profile.update.useMutation({
    onSuccess: () => utils.profile.me.invalidate(),
  });
  const uploadUrl = trpc.files.uploadUrl.useMutation();
  const commit = trpc.files.commit.useMutation();

  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const displayName = name ?? profile.data?.displayName ?? "";

  async function onSaveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!displayName.trim()) return;
    await update.mutateAsync({ displayName: displayName.trim() });
    setName(null);
  }

  async function onPickAvatar(file: File) {
    setError(null);
    setBusy(true);
    try {
      const { key, uploadUrl: url } = await uploadUrl.mutateAsync({
        name: file.name || "avatar.png",
        contentType: (file.type || "image/png") as "image/png" | "image/jpeg" | "image/gif" | "image/webp",
      });
      const res = await fetch(url, { method: "PUT", body: file, headers: { "content-type": file.type } });
      if (!res.ok) throw new Error("Tải ảnh lên chưa được.");
      await commit.mutateAsync({ key, name: file.name || "avatar.png" });
      await update.mutateAsync({ avatarKey: key });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tải ảnh lên chưa được.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ChatShell themeId={profile.data?.theme ?? "hong"}>
      <AppHeader title="Nhắn tin" />
      <div className="mx-auto w-full max-w-lg flex-1 overflow-y-auto px-4 py-6">
        <header className="mb-5 flex items-center gap-3">
          <Link to="/nhan-tin">
            <a className="rounded-full px-2 py-1 text-sm font-semibold text-[var(--chat-accent)]">←</a>
          </Link>
          <h1 className="font-display text-2xl font-extrabold">Hồ sơ của em</h1>
        </header>

        {profile.data && (
          <div className="mb-6 flex flex-col items-center gap-3 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-5">
            <Avatar name={profile.data.displayName} avatarKey={profile.data.avatarKey} size={88} />
            <p className="font-display text-xl font-bold">{profile.data.displayName}</p>
            <p className="text-sm text-[var(--chat-ink-soft)]">@{profile.data.username}</p>
            <p className="text-sm text-[var(--chat-ink-soft)]">
              Mã kết bạn: <strong className="tracking-widest text-[var(--chat-accent)]">{profile.data.publicId}</strong>
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onPickAvatar(f);
              }}
            />
            <Button
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {busy ? "Đang tải ảnh…" : "Đổi ảnh đại diện"}
            </Button>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        )}

        <form onSubmit={(event) => { void onSaveName(event); }} className="mb-6 space-y-2 rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
          <Label htmlFor="displayName">Tên hiển thị</Label>
          <div className="flex gap-2">
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              className="rounded-full"
            />
            <Button type="submit" className="rounded-full" disabled={update.isPending || !displayName.trim()}>
              Lưu
            </Button>
          </div>
        </form>

        <section className="rounded-2xl border border-[var(--chat-line)] bg-[var(--chat-surface)] p-4">
          <h2 className="mb-3 font-display text-lg font-bold">Màu chủ đề</h2>
          <div className="flex flex-wrap gap-2">
            {CHAT_THEMES.map((t) => {
              const on = profile.data?.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => update.mutate({ theme: t.id })}
                  className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm"
                  style={{
                    borderColor: t.accent,
                    backgroundColor: on ? t.accent : "transparent",
                    color: on ? t.accentInk : "var(--chat-ink)",
                  }}
                >
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: t.accent }} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </ChatShell>
  );
}
