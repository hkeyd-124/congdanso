import type { CSSProperties, ReactNode } from "react";
import { chatTheme } from "@shared/chat";

// Applies a chat colour theme to a subtree by setting CSS custom properties.
// Every chat surface reads these vars, so switching theme is one prop change.
export function ChatShell({
  themeId,
  children,
  className = "",
}: {
  themeId: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  const t = chatTheme(themeId);
  const style = {
    "--chat-bg": t.bg,
    "--chat-surface": t.surface,
    "--chat-ink": t.ink,
    "--chat-ink-soft": t.inkSoft,
    "--chat-line": t.line,
    "--chat-accent": t.accent,
    "--chat-accent-ink": t.accentInk,
    "--chat-bubble": t.bubble,
    "--chat-bubble-in": t.bubbleIn,
    backgroundColor: t.bg,
    color: t.ink,
  } as CSSProperties;

  return (
    <div className={`app-shell flex h-full flex-col ${className}`} style={style}>
      {children}
    </div>
  );
}
