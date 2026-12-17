import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/_core/trpc";
import {
  computeGrid,
  loadHostSession,
  loadHostSessions,
  saveHostSession,
  clearHostSession,
  safeZipName,
} from "@/lib/slideshow";
import { buildZip, fetchBytes } from "@/lib/zip";
import { X, Download, Copy, Check, RefreshCw, ArrowLeft, Plus, Layers } from "lucide-react";

// ── Luồng Chiếu — the operator's screen ──────────────────────────────────────
//
// A white stage that holds photos and nothing else. Everything the operator
// touches (the code, download-all, close) sits in a slim bar that stays out of
// the way and hides itself while a session is running with images on screen.
//
// The session id and its hostToken live in this browser's localStorage — that
// token is the only thing that may delete a photo or close the room. Several
// rooms can be open at once, each with its own code; the URL names the room
// being shown (/trinh-chieu-anh/chieu/<sessionId>).

const POLL_MS = 1500;
const CODE_FONT = "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif";

export default function TrinhChieuChieu() {
  const [location, navigate] = useLocation();
  const routeSessionId = (() => {
    const m = /^\/trinh-chieu-anh\/chieu\/([0-9a-fA-F-]{36})/.exec(location);
    return m ? m[1] : null;
  })();
  const [host, setHost] = useState(() => loadHostSession(routeSessionId));
  const [rooms, setRooms] = useState(() => loadHostSessions());
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const openM = trpc.slideshow.open.useMutation();
  const stateQ = trpc.slideshow.state.useQuery(
    { sessionId: host?.sessionId ?? "00000000-0000-4000-8000-000000000000" },
    {
      enabled: !!host,
      refetchInterval: POLL_MS,
      retry: false,
      // A closed session answers NOT_FOUND; stop asking until we open another.
      retryOnMount: false,
    },
  );

  const openSession = useCallback(async () => {
    setOpening(true);
    setOpenError(null);
    try {
      const res = await openM.mutateAsync();
      const next = { sessionId: res.sessionId, hostToken: res.hostToken, code: res.code, openedAt: Date.now() };
      saveHostSession(next);
      setRooms(loadHostSessions());
      setHost(next);
      navigate(`/trinh-chieu-anh/chieu/${next.sessionId}`);
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "Không mở được phòng chiếu.");
    } finally {
      setOpening(false);
    }
  }, [openM, navigate]);

  // First visit with no saved room: make one. A saved room the server no longer
  // knows (it was closed elsewhere, or swept after 12h idle) is dropped the same way.
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    if (!host) void openSession();
  }, [host, openSession]);

  // Switching rooms (a different sessionId in the URL) loads that room's token.
  useEffect(() => {
    if (!routeSessionId) return;
    if (host?.sessionId === routeSessionId) return;
    const hit = loadHostSession(routeSessionId);
    if (hit) setHost(hit);
  }, [routeSessionId, host?.sessionId]);

  const sessionGone = !!stateQ.error;
  useEffect(() => {
    if (sessionGone && host) {
      clearHostSession(host.sessionId);
      setRooms(loadHostSessions());
      setHost(null);
      void openSession();
    }
  }, [sessionGone, host, openSession]);

  const images = stateQ.data?.images ?? [];
  const code = stateQ.data?.code ?? host?.code ?? "····";

  // ── Layout: as many columns as make every photo as large as possible ─────
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 1280, h: 720 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const grid = useMemo(() => computeGrid(images.length || 1, stage.w || 1, stage.h || 1), [images.length, stage.w, stage.h]);

  // ── Operator actions ─────────────────────────────────────────────────────
  const utils = trpc.useUtils();
  const removeM = trpc.slideshow.removeImage.useMutation();
  const closeM = trpc.slideshow.close.useMutation();

  const [confirmClose, setConfirmClose] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const hideTimer = useRef<number | null>(null);
  // Single-photo view: click a photo to fill the screen with it, X top-left to leave.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? images.find((i) => i.id === viewingId) ?? null : null;

  useEffect(() => {
    if (viewingId && !images.some((i) => i.id === viewingId)) setViewingId(null);
  }, [images, viewingId]);

  useEffect(() => {
    if (!viewing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewingId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // With photos on screen the bar steps out of the way; touching the screen
  // brings it back for a few seconds. Hovering it keeps it there.
  useEffect(() => {
    if (images.length === 0) {
      setChromeVisible(true);
      return;
    }
    const wake = () => {
      setChromeVisible(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setChromeVisible(false), 4000);
    };
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [images.length]);

  async function onRemove(imageId: string, name: string) {
    if (!host) return;
    setBusyId(imageId);
    try {
      await removeM.mutateAsync({ sessionId: host.sessionId, hostToken: host.hostToken, imageId });
      await utils.slideshow.state.invalidate({ sessionId: host.sessionId });
      setToast(`Đã xoá ảnh "${name}".`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Không xoá được ảnh.");
    } finally {
      setBusyId(null);
    }
  }

  async function onClose() {
    if (!host) return;
    setConfirmClose(false);
    try {
      await closeM.mutateAsync({ sessionId: host.sessionId, hostToken: host.hostToken });
    } catch {
      // Even if the server no longer knows the room, this browser is done with it.
    }
    clearHostSession(host.sessionId);
    setRooms(loadHostSessions());
    setHost(null);
    // Closing the room ends this flow: go back to the role picker.
    navigate("/trinh-chieu-anh");
  }

  async function onDownloadAll() {
    if (images.length === 0) return;
    setDownloading(true);
    try {
      const entries = [];
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        try {
          const bytes = await fetchBytes(`/app-storage/${img.key}`);
          entries.push({ name: safeZipName(i, img.name, null), data: bytes });
        } catch {
          // One missing object must not sink the whole download.
        }
      }
      if (entries.length === 0) {
        setToast("Không tải được ảnh nào.");
        return;
      }
      const blob = buildZip(entries);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `trinh-chieu-${code}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setDownloading(false);
    }
  }

  async function onCopyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setToast("Không sao chép được mã.");
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────
  if (!host || opening) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-white">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-slate-700" />
          <p className="text-base text-slate-500">Đang mở phòng chiếu…</p>
          {openError && <p className="mt-3 max-w-xs text-sm text-red-500">{openError}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-white text-slate-900">
      {/* The stage — white, and nothing on it but the photos. */}
      <div ref={stageRef} className="absolute inset-0 flex items-center justify-center bg-white">
        {images.length === 0 ? (
          images.length === 0 && !stateQ.isLoading ? (
            <div className="flex flex-col items-center gap-4 px-6 text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">Mã vào phòng</p>
              <p
                data-testid="host-code"
                className="text-[clamp(4rem,15vw,10rem)] font-bold leading-none tracking-[0.18em] text-slate-900"
                style={{ fontFamily: CODE_FONT }}
              >
                {code}
              </p>
              <p className="max-w-md text-base text-slate-500">
                Cả lớp nhập mã này ở Luồng Nạp để gửi ảnh lên. Ảnh gửi tới sẽ hiện ngay tại đây.
              </p>
            </div>
          ) : (
            <p className="text-base text-slate-400">Đang tải phòng chiếu…</p>
          )
        ) : (
          <div
            className="grid h-full w-full place-items-center gap-2 p-2"
            style={{
              gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
            data-testid="host-grid"
            data-cols={grid.cols}
            data-rows={grid.rows}
          >
            {images.map((img) => (
              <figure
                key={img.id}
                className="group relative m-0 flex h-full min-h-0 w-full min-w-0 items-center justify-center"
                data-testid="host-image"
              >
                <img
                  src={`/app-storage/${img.key}`}
                  alt={img.name}
                  className="max-h-full max-w-full cursor-zoom-in object-contain"
                  draggable={false}
                  onClick={() => setViewingId(img.id)}
                  data-testid="host-image-open"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onRemove(img.id, img.name);
                  }}
                  disabled={busyId === img.id}
                  aria-label={`Xoá ảnh ${img.name}`}
                  title="Xoá ảnh"
                  className="pointer-events-none absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/60 text-white opacity-0 shadow-lg transition-opacity hover:bg-red-500 hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 disabled:opacity-40"
                  data-testid="host-image-remove"
                >
                  <X className="h-6 w-6" />
                </button>
              </figure>
            ))}
          </div>
        )}
      </div>

      {/* Operator bar — back arrow top-left, rooms/code/download/close top-right. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex w-full items-start justify-between gap-2 p-3 transition-opacity duration-300 ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={() => navigate("/trinh-chieu-anh")}
          aria-label="Quay lại"
          title="Quay lại (phòng vẫn mở)"
          data-testid="host-back"
          className={`pointer-events-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white/90 text-slate-700 shadow-lg backdrop-blur hover:bg-slate-100 ${
            chromeVisible ? "" : "pointer-events-none"
          }`}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div
          className={`pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/90 px-2 py-1.5 shadow-lg backdrop-blur ${
            chromeVisible ? "" : "pointer-events-none"
          }`}
        >
          <button
            type="button"
            onClick={() => setRoomsOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            title="Các phòng đang mở"
            data-testid="host-rooms"
          >
            <Layers className="h-4 w-4" />
            <span className="hidden sm:inline">Phòng ({rooms.length})</span>
          </button>

          <span className="h-6 w-px bg-slate-200" />

          <button
            type="button"
            onClick={onCopyCode}
            className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            title="Sao chép mã"
            data-testid="host-copy-code"
          >
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Mã</span>
            <span className="font-bold tracking-[0.15em]" style={{ fontFamily: CODE_FONT }}>
              {code}
            </span>
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4 text-slate-400" />}
          </button>

          <span className="h-6 w-px bg-slate-200" />

          <button
            type="button"
            onClick={onDownloadAll}
            disabled={images.length === 0 || downloading}
            className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            title="Tải tất cả ảnh (zip)"
            data-testid="host-download-all"
          >
            {downloading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="hidden sm:inline">Tải tất cả ({images.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClose(true)}
            aria-label="Đóng phòng chiếu"
            title="Đóng phòng chiếu"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"
            data-testid="host-close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Rooms panel — every room this browser operates, plus a new one. */}
      {roomsOpen && (
        <div
          className="absolute right-3 top-16 z-30 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
          data-testid="host-rooms-panel"
        >
          <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Phòng đang mở
          </p>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {rooms.map((r) => (
              <li key={r.sessionId}>
                <button
                  type="button"
                  onClick={() => {
                    setRoomsOpen(false);
                    if (r.sessionId !== host?.sessionId) {
                      setHost(r);
                      navigate(`/trinh-chieu-anh/chieu/${r.sessionId}`);
                    }
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm hover:bg-slate-100 ${
                    r.sessionId === host?.sessionId ? "bg-slate-100 font-semibold" : ""
                  }`}
                  data-testid="host-room-item"
                >
                  <span className="font-bold tracking-[0.15em]" style={{ fontFamily: CODE_FONT }}>
                    {r.code}
                  </span>
                  <span className="text-xs text-slate-400">
                    {r.sessionId === host?.sessionId ? "Đang chiếu" : "Mở"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setRoomsOpen(false);
              void openSession();
            }}
            disabled={opening}
            className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            data-testid="host-room-new"
          >
            <Plus className="h-4 w-4" />
            Mở phòng mới
          </button>
        </div>
      )}

      {/* Single-photo view — fills the screen; X top-left leaves it. */}
      {viewing && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-white p-3"
          data-testid="host-viewer"
        >
          <img
            src={`/app-storage/${viewing.key}`}
            alt={viewing.name}
            className="max-h-full max-w-full object-contain"
            draggable={false}
          />
          <button
            type="button"
            onClick={() => setViewingId(null)}
            aria-label="Thoát xem từng hình"
            title="Thoát xem từng hình"
            data-testid="host-viewer-close"
            className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white/90 text-slate-700 shadow-lg backdrop-blur hover:bg-slate-100"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Close confirmation */}
      {confirmClose && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="close-title"
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
            data-testid="close-dialog"
          >
            <h2 id="close-title" className="font-display text-xl font-bold text-slate-900">
              Đóng phòng chiếu?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Toàn bộ ảnh đã gửi và lịch sử của phòng này sẽ bị xoá vĩnh viễn. Mã{" "}
              <strong className="text-slate-800">{code}</strong> sẽ hết hiệu lực ngay.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClose(false)}
                className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                data-testid="close-cancel"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
                data-testid="close-confirm"
              >
                Đóng và xoá hết
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
