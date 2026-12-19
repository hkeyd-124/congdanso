import { Link } from "wouter";

// App "Phòng thí nghiệm bảo mật" (Password Lab) — a standalone page served as a
// static file from client/public/password-lab/ and embedded here in a
// full-height iframe. It keeps its own screens, points and badges; this wrapper
// only adds a slim bar to get back to the menu.
export default function PasswordLab() {
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2">
        <Link to="/">
          <a className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">
            ← Về menu
          </a>
        </Link>
        <span className="text-sm font-semibold text-muted-foreground">Phòng thí nghiệm bảo mật</span>
      </div>
      <iframe
        title="Phòng thí nghiệm bảo mật"
        src="/password-lab/index.html"
        className="min-h-0 flex-1 border-0"
        allow="fullscreen"
      />
    </div>
  );
}
