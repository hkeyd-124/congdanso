import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/_core/trpc";
import {
  ALLOWED_IMAGE_TYPES,
  clearGuestSession,
  formatClock,
  loadGuestSession,
  loadHistory,
  pushHistory,
  saveGuestSession,
  uploadClient,
  type GuestSession,
  type UploadEntry,
} from "@/lib/slideshow";
import { LogIn, Plus, Camera, X, Send } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

// ── Luồng Nạp — the uploader's page (a student on a phone) ──────────────────
//
// Deliberately almost empty: one big plus in the middle, and one line telling
// the student what they have sent. Joining takes a 4-digit code, which is the
// only thing that connects this page to the operator's screen.
//
// Picked photos wait in a small tray first: the student sees them, can drop one
// picked by mistake, and only then presses Gửi.

const POLL_MS = 2500;

type Pending = { id: string; file: File; url: string };

export default function TrinhChieuNap() {
  const [guest, setGuest] = useState<GuestSession | null>(() => loadGuestSession());
  const [history, setHistory] = useState<UploadEntry[]>(() => loadHistory());
  const [codeInput, setCodeInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);

  const joinM = trpc.slideshow.join.useMutation();
  const utils = trpc.useUtils();

  // While joined, poll the session so a closed room is noticed right away.
  const stateQ = trpc.slideshow.state.useQuery(
    { sessionId: guest?.sessionId ?? "00000000-0000-4000-8000-000000000000" },
    { enabled: !!guest, refetchInterval: POLL_MS, retry: false, retryOnMount: false },
  );

  useEffect(() => {
    if (!guest || !stateQ.error) return;
    // Defer the session reset to the next task to avoid cascading renders in the effect.
    const task = window.setTimeout(() => {
      clearGuestSession();
      setGuest(null);
      setJoinError("Phòng chiếu đã đóng. Hãy nhập mã mới nếu thầy/cô mở phòng khác.");
    }, 0);
    return () => window.clearTimeout(task);
  }, [guest, stateQ.error]);

  async function onJoin(e: React.FormEvent) {
    e.preventDefault();
    const code = codeInput.trim();
    if (!/^\d{4}$/.test(code)) {
      setJoinError("Mã vào phòng gồm đúng 4 chữ số.");
      return;
    }
    setJoinError(null);
    setBusy(true);
    try {
      const res = await joinM.mutateAsync({ code });
      const next = { sessionId: res.sessionId, code: res.code };
      saveGuestSession(next);
      setGuest(next);
      setCodeInput("");
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Không vào được phòng chiếu.");
    } finally {
      setBusy(false);
    }
  }

  function queueFiles(files: FileList | File[]) {
    setUploadError(null);
    const list = Array.from(files);
    if (list.length === 0) return;
    const accepted: Pending[] = [];
    let rejected = false;
    for (const file of list) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        rejected = true;
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file),
      });
    }
    if (rejected) setUploadError("Chỉ gửi được ảnh PNG, JPEG, GIF, WebP hoặc AVIF.");
    if (accepted.length > 0) setPending((prev) => [...prev, ...accepted]);
  }

  function dropPending(id: string) {
    setPending((prev) => {
      const hit = prev.find((p) => p.id === id);
      if (hit) URL.revokeObjectURL(hit.url);
      return prev.filter((p) => p.id !== id);
    });
  }

  async function sendPending() {
    if (!guest || pending.length === 0) return;
    setUploadError(null);
    setBusy(true);
    let ok = 0;
    let lastError: string | null = null;
    const sentIds: string[] = [];
    for (const item of pending) {
      const file = item.file;
      try {
        // The bucket refuses browser PUTs (no CORS), so the file goes through
        // the server: begin → parts → finish.
        // The tRPC body cap is 128 KB, so each base64 part must stay under it:
        // 88 KB of bytes → ~117 KB of base64 + JSON envelope. Parts go up in
        // parallel (12 at a time) so a photo finishes in a few seconds instead
        // of one round trip per part.
        const CHUNK = 88 * 1024;
        const PARALLEL = 12;
        const partCount = Math.max(1, Math.ceil(file.size / CHUNK));
        const { uploadId } = await uploadClient.slideshow.beginUpload.mutate({
          sessionId: guest.sessionId,
          name: file.name || "anh.png",
          contentType: file.type,
          size: file.size,
          partCount,
        });
        const sendPart = async (i: number) => {
          const slice = file.slice(i * CHUNK, (i + 1) * CHUNK);
          const buf = new Uint8Array(await slice.arrayBuffer());
          let bin = "";
          for (let j = 0; j < buf.length; j += 0x8000) {
            bin += String.fromCharCode(...buf.subarray(j, j + 0x8000));
          }
          await uploadClient.slideshow.uploadChunk.mutate({
            sessionId: guest.sessionId,
            uploadId,
            idx: i,
            data: btoa(bin),
          });
        };
        for (let start = 0; start < partCount; start += PARALLEL) {
          const batch: Promise<void>[] = [];
          for (let i = start; i < Math.min(start + PARALLEL, partCount); i++) {
            batch.push(sendPart(i));
          }
          await Promise.all(batch);
        }
        await uploadClient.slideshow.finishUpload.mutate({ sessionId: guest.sessionId, uploadId });
        ok++;
        sentIds.push(item.id);
        setHistory(pushHistory({ name: file.name || "anh", at: Date.now(), code: guest.code }));
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Ảnh chưa tải lên được, em thử lại nhé.";
      }
    }
    // Sent photos leave the tray; a failed one stays so it can be retried.
    setPending((prev) => {
      for (const p of prev) if (sentIds.includes(p.id)) URL.revokeObjectURL(p.url);
      return prev.filter((p) => !sentIds.includes(p.id));
    });
    if (ok > 0) {
      await utils.slideshow.state.invalidate({ sessionId: guest.sessionId });
      if (lastError) setUploadError(lastError);
    } else if (lastError) {
      setUploadError(lastError);
    }
    setBusy(false);
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) queueFiles(e.target.files);
    e.target.value = "";
  }

  function onLeave() {
    for (const p of pending) URL.revokeObjectURL(p.url);
    setPending([]);
    clearGuestSession();
    setGuest(null);
    setUploadError(null);
  }

  // ── Not joined yet: the code form ─────────────────────────────────────────
  if (!guest) {
    return (
      <main className="flex min-h-screen flex-col bg-white">
        <AppHeader title="Trình chiếu ảnh" backTo="/trinh-chieu-anh" />
        <div className="flex flex-1 items-center justify-center px-5">
        <div className="w-full max-w-sm">
          <h1
            className="text-center text-3xl font-bold tracking-tight text-slate-900"
            style={{ fontFamily: "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif" }}
          >
            Gửi ảnh lên màn hình
          </h1>
          <p className="mt-2 text-center text-sm text-slate-500">
            Nhập mã 4 số đang hiện trên màn hình lớn.
          </p>
          <form onSubmit={(event) => { void onJoin(event); }} className="mt-6 space-y-3">
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="0000"
              aria-label="Mã vào phòng"
              data-testid="guest-code-input"
              className="h-16 w-full rounded-2xl border-2 border-slate-200 bg-white text-center text-4xl font-bold tracking-[0.4em] text-slate-900 outline-none focus:border-slate-900"
              style={{ fontFamily: "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif" }}
            />
            {joinError && (
              <p className="text-center text-sm text-red-500" data-testid="guest-join-error">
                {joinError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <Link to="/trinh-chieu-anh">
                <a
                  className="flex h-12 items-center justify-center gap-1.5 rounded-2xl px-4 text-base font-semibold text-slate-500 hover:bg-slate-100"
                  data-testid="guest-back"
                >
                  ← Quay lại
                </a>
              </Link>
              <span className="h-7 w-px shrink-0 bg-slate-200" aria-hidden="true" />
              <button
                type="submit"
                disabled={busy || codeInput.length !== 4}
                data-testid="guest-join-submit"
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <LogIn className="h-5 w-5" />
                Vào phòng
              </button>
            </div>
          </form>
        </div>
        </div>
      </main>
    );
  }

  const roomHistory = history.filter((h) => h.code === guest.code);

  // ── Joined: one plus in the middle, one line of history ───────────────────
  return (
    <main className="relative flex min-h-screen flex-col bg-white">
      <AppHeader title="Trình chiếu ảnh" backTo="/trinh-chieu-anh" />
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
        multiple
        className="hidden"
        data-testid="guest-file-input"
        onChange={onPick}
      />

      <header className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={onLeave}
          className="rounded-full px-3 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100"
          data-testid="guest-leave"
        >
          ← Đổi mã
        </button>
        <span
          className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-600"
          data-testid="guest-room-code"
        >
          Phòng <span className="tracking-[0.15em]">{guest.code}</span>
        </span>
      </header>

      <div className="flex flex-1 items-center justify-center px-6">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Chọn ảnh để gửi"
          data-testid="guest-plus"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files) queueFiles(e.dataTransfer.files);
          }}
          className={`flex h-56 w-56 items-center justify-center rounded-[3rem] border-2 border-dashed transition-colors ${
            dragging ? "border-slate-900 bg-slate-50" : "border-slate-300 hover:border-slate-500 hover:bg-slate-50"
          } disabled:opacity-50 sm:h-64 sm:w-64`}
        >
          {busy ? (
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-slate-800" />
          ) : (
            <Plus className="h-28 w-28 text-slate-400" strokeWidth={1.5} data-testid="guest-plus-icon" />
          )}
        </button>
      </div>

      {pending.length > 0 && (
        <section className="mx-auto w-full max-w-2xl px-4 pb-2" data-testid="guest-pending">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {pending.map((p) => (
              <div
                key={p.id}
                className="relative h-24 w-24 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
                data-testid="guest-pending-item"
              >
                <img src={p.url} alt={p.file.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => dropPending(p.id)}
                  disabled={busy}
                  aria-label={`Bỏ ảnh ${p.file.name}`}
                  title="Bỏ ảnh này"
                  data-testid="guest-pending-remove"
                  className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/70 text-white hover:bg-red-500 disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => void sendPending()}
              disabled={busy}
              data-testid="guest-send"
              className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {busy ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <Send className="h-5 w-5" />
              )}
              Gửi {pending.length} ảnh
            </button>
          </div>
        </section>
      )}

      {uploadError && (
        <p className="px-6 text-center text-sm text-red-500" data-testid="guest-upload-error">
          {uploadError}
        </p>
      )}

      <footer className="px-6 pb-8 pt-4 text-center">
        {roomHistory.length === 0 ? (
          <p className="text-sm text-slate-400">Bấm dấu cộng để chọn ảnh gửi lên màn hình.</p>
        ) : (
          <p className="text-sm text-slate-500" data-testid="guest-history">
            <Camera className="mr-1.5 inline h-4 w-4" />
            Lần gần nhất: {roomHistory[0].name} · {formatClock(roomHistory[0].at)}
            {roomHistory.length > 1 ? ` · đã gửi ${roomHistory.length} ảnh` : ""}
          </p>
        )}
      </footer>
    </main>
  );
}
