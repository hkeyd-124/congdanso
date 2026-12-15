// Shared between client and server: the chat colour themes and the small
// helpers both sides need. Kept out of shared/constants.ts so the chat feature
// stays in one place.

/**
 * The colour themes a student can pick for the chat UI. `id` is what is stored
 * in `profiles.theme` / `conversations.theme`; the rest are CSS custom-property
 * values the client applies to the chat shell.
 *
 * Every theme is a LIGHT theme on purpose — the app is for school children and
 * a dark chat was explicitly not wanted. `bubble` is the colour of a message
 * the student sent; `bubbleIn` is one they received.
 */
export const CHAT_THEMES = [
  {
    id: "hong",
    label: "Hồng đào",
    bg: "#FFF6F8",
    surface: "#FFFFFF",
    ink: "#3B2A31",
    inkSoft: "#8A6E78",
    line: "#F3DCE3",
    accent: "#E8557F",
    accentInk: "#FFFFFF",
    bubble: "#E8557F",
    bubbleIn: "#FFFFFF",
  },
  {
    id: "xanh-ngoc",
    label: "Xanh ngọc",
    bg: "#F2FBF9",
    surface: "#FFFFFF",
    ink: "#1F3A36",
    inkSoft: "#6B8A84",
    line: "#D6EDE8",
    accent: "#0E9C86",
    accentInk: "#FFFFFF",
    bubble: "#0E9C86",
    bubbleIn: "#FFFFFF",
  },
  {
    id: "cam-nang",
    label: "Cam nắng",
    bg: "#FFF9F0",
    surface: "#FFFFFF",
    ink: "#3D2E1C",
    inkSoft: "#8C7A62",
    line: "#F2E3CC",
    accent: "#E8892B",
    accentInk: "#FFFFFF",
    bubble: "#E8892B",
    bubbleIn: "#FFFFFF",
  },
  {
    id: "tim-mong",
    label: "Tím mộng",
    bg: "#F9F6FF",
    surface: "#FFFFFF",
    ink: "#2F2745",
    inkSoft: "#7C7296",
    line: "#E6DFF7",
    accent: "#7C5CD6",
    accentInk: "#FFFFFF",
    bubble: "#7C5CD6",
    bubbleIn: "#FFFFFF",
  },
  {
    id: "xanh-bien",
    label: "Xanh biển",
    bg: "#F3F8FF",
    surface: "#FFFFFF",
    ink: "#1E2E45",
    inkSoft: "#6B7E99",
    line: "#DCE8F7",
    accent: "#2F7DE1",
    accentInk: "#FFFFFF",
    bubble: "#2F7DE1",
    bubbleIn: "#FFFFFF",
  },
  {
    id: "xanh-la",
    label: "Xanh lá",
    bg: "#F5FBF2",
    surface: "#FFFFFF",
    ink: "#26361F",
    inkSoft: "#6E8563",
    line: "#DFEFD6",
    accent: "#4E9E3A",
    accentInk: "#FFFFFF",
    bubble: "#4E9E3A",
    bubbleIn: "#FFFFFF",
  },
] as const;

export type ChatThemeId = (typeof CHAT_THEMES)[number]["id"];

export const CHAT_THEME_IDS = CHAT_THEMES.map((t) => t.id) as ChatThemeId[];

export const DEFAULT_CHAT_THEME: ChatThemeId = "hong";

/** The theme for an id, falling back to the default for an unknown one. */
export function chatTheme(id: string | null | undefined) {
  return CHAT_THEMES.find((t) => t.id === id) ?? CHAT_THEMES[0];
}

/** The synthetic email a login name maps to (see drizzle/schema.ts). */
export const LOGIN_EMAIL_DOMAIN = "hocsinh.local";

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${LOGIN_EMAIL_DOMAIN}`;
}

/** Login names: letters, digits, dot, underscore, hyphen. 3–20 characters. */
export const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,20}$/;

/** A 5-digit friend code, e.g. "04217". */
export const PUBLIC_ID_PATTERN = /^[0-9]{5}$/;

/** Up to two initials for the avatar fallback. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** "vừa xong" / "5 phút" / "3 giờ" / "12/03" — a short, child-friendly stamp. */
export function shortTime(iso: string | Date, now: Date = new Date()): string {
  const then = typeof iso === "string" ? new Date(iso) : iso;
  const diffMs = now.getTime() - then.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "vừa xong";
  if (mins < 60) return `${mins} phút`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày`;
  const d = String(then.getDate()).padStart(2, "0");
  const m = String(then.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}`;
}
