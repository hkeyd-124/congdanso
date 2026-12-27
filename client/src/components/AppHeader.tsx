import { Link } from "wouter";

// Thanh đầu trang dùng chung cho mọi app con: thẻ "← Về menu" cố định ở trên
// cùng (sticky) + tên app. Một chỗ duy nhất để kích thước đồng bộ ở mọi app.
export function AppHeader({
  title,
  backTo = "/",
  backLabel = "← Về menu",
}: {
  title: string;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <div
      className="sticky top-0 z-30 flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2"
      data-testid="app-header"
    >
      <Link to={backTo}>
        <a className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">
          {backLabel}
        </a>
      </Link>
      <span className="text-sm font-semibold text-muted-foreground">{title}</span>
    </div>
  );
}
