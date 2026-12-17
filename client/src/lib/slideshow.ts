// Client-side helpers for the "Trình chiếu ảnh" sub-app.
//
// Nothing here talks to the server — it is the small amount of state the two
// flows keep in the browser: the host's secret for the session it opened, the
// guest's joined session, and the one-line upload history.

import { createTRPCClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../../server/routers";

/**
 * A client that never batches. Upload parts are large (up to ~117 KB of base64)
 * and the server caps a tRPC body at 128 KB, so two parts batched into one
 * request would be refused. Each part goes out as its own POST.
 */
export const uploadClient = createTRPCClient<AppRouter>({
  links: [httpLink({ url: "/trpc", transformer: superjson })],
});

export type HostSession = { sessionId: string; hostToken: string; code: string; openedAt?: number };
export type GuestSession = { sessionId: string; code: string };
export type UploadEntry = { name: string; at: number; code: string };

const HOST_KEY = "trinh_chieu_anh.host.v1";
const HOSTS_KEY = "trinh_chieu_anh.hosts.v2";
const GUEST_KEY = "trinh_chieu_anh.guest.v1";
const HISTORY_KEY = "trinh_chieu_anh.history.v1";

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A full or blocked localStorage must not break the page.
  }
}

function isHostSession(s: unknown): s is HostSession {
  const h = s as HostSession | null;
  return !!h && typeof h.sessionId === "string" && typeof h.hostToken === "string" && typeof h.code === "string";
}

/**
 * Every room this browser operates, most recently opened first.
 *
 * One device can run several rooms at once (several classes, several
 * projectors), each with its own 4-digit code and its own hostToken. The old
 * single-room key is read once so a room opened before this change is kept.
 */
export function loadHostSessions(): HostSession[] {
  const list = readJson<HostSession[]>(HOSTS_KEY);
  const out: HostSession[] = Array.isArray(list) ? list.filter(isHostSession) : [];
  const legacy = readJson<HostSession>(HOST_KEY);
  if (isHostSession(legacy) && !out.some((h) => h.sessionId === legacy.sessionId)) {
    out.push(legacy);
  }
  return out;
}

/** The room to show by default: the one named in the URL, else the newest. */
export function loadHostSession(sessionId?: string | null): HostSession | null {
  const all = loadHostSessions();
  if (sessionId) {
    const hit = all.find((h) => h.sessionId === sessionId);
    if (hit) return hit;
  }
  return all[0] ?? null;
}

/** Add or refresh a room; it becomes the most recent one. */
export function saveHostSession(s: HostSession): void {
  const next = [
    { ...s, openedAt: s.openedAt ?? Date.now() },
    ...loadHostSessions().filter((h) => h.sessionId !== s.sessionId),
  ];
  writeJson(HOSTS_KEY, next);
  writeJson(HOST_KEY, null);
}

/** Forget one room (or every room when no id is given). */
export function clearHostSession(sessionId?: string): void {
  if (!sessionId) {
    writeJson(HOSTS_KEY, null);
    writeJson(HOST_KEY, null);
    return;
  }
  writeJson(HOSTS_KEY, loadHostSessions().filter((h) => h.sessionId !== sessionId));
  writeJson(HOST_KEY, null);
}

export function loadGuestSession(): GuestSession | null {
  const s = readJson<GuestSession>(GUEST_KEY);
  return s && typeof s.sessionId === "string" && typeof s.code === "string" ? s : null;
}
export function saveGuestSession(s: GuestSession): void {
  writeJson(GUEST_KEY, s);
}
export function clearGuestSession(): void {
  writeJson(GUEST_KEY, null);
}

const HISTORY_MAX = 50;

/** Upload history, newest first. With a code, only that room's entries. */
export function loadHistory(code?: string): UploadEntry[] {
  const list = readJson<UploadEntry[]>(HISTORY_KEY);
  const all = Array.isArray(list) ? list.filter((e) => e && typeof e.name === "string") : [];
  return code ? all.filter((e) => e.code === code) : all;
}

/** Prepend one upload and cap the list. Returns the new list. */
export function pushHistory(entry: UploadEntry): UploadEntry[] {
  const next = [entry, ...loadHistory()].slice(0, HISTORY_MAX);
  writeJson(HISTORY_KEY, next);
  return next;
}

/** The image types the platform's storage whitelist accepts. */
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];

/** "14:32" in the student's own timezone. */
export function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * How many columns and rows to lay `count` images out in so that every one of
 * them is as large as possible inside a `width` × `height` screen.
 *
 * Tries every column count and scores it by the SMALLEST cell it produces —
 * a tile holding an image can never be bigger than the shorter side of its
 * cell. So on a 16:9 screen 2 images go side by side (not stacked), 4 form a
 * 2×2 square, and 5 come out as a 3×2 grid.
 */
export function computeGrid(count: number, width: number, height: number): { cols: number; rows: number } {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return { cols: 1, rows: 1 };
  let best = { cols: n, rows: 1, score: -1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    if (cols * rows - n >= cols) continue; // a shorter arrangement exists for the same columns
    const cellW = width / cols;
    const cellH = height / rows;
    const empty = cols * rows - n;
    // The shorter side limits the image; a small penalty prefers fuller grids.
    const score = Math.min(cellW, cellH) * (1 - 0.04 * (empty / (cols * rows)));
    if (score > best.score) best = { cols, rows, score };
  }
  return { cols: best.cols, rows: best.rows };
}

/** A safe file name inside the zip: the original name without its directory. */
export function safeZipName(i: number, original: string, contentType: string | null): string {
  const last = original.split(/[/\\]/).pop() ?? "anh";
  const dot = last.lastIndexOf(".");
  const stemRaw = dot > 0 ? last.slice(0, dot) : last;
  const stem = stemRaw.replace(/[^A-Za-z0-9._-]/g, "").replace(/^\.+/, "") || "anh";
  let ext = dot > 0 ? last.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "").slice(0, 5) : "";
  if (!ext) {
    ext = contentType === "image/png" ? "png"
      : contentType === "image/gif" ? "gif"
      : contentType === "image/webp" ? "webp"
      : contentType === "image/avif" ? "avif"
      : "jpg";
  }
  return `${String(i + 1).padStart(2, "0")}-${stem}.${ext}`;
}
