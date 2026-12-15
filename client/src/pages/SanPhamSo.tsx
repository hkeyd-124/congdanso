import { Link } from "wouter";

// App "Sản phẩm số" — the original standalone page, served as a static file
// from client/public/san-pham-so/ and embedded here in a full-height iframe.
// It keeps its own welcome screen, its 4 tabs and its localStorage data; this
// wrapper only adds a slim bar to get back to the menu.
export default function SanPhamSo() {
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2">
        <Link to="/">
          <a className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">
            ← Về menu
          </a>
        </Link>
        <span className="text-sm font-semibold text-muted-foreground">Sản phẩm số</span>
      </div>
      <iframe
        title="Sản phẩm số"
        src="/san-pham-so/index.html"
        className="min-h-0 flex-1 border-0"
        allow="camera; microphone; clipboard-write; fullscreen"
      />
    </div>
  );
}
