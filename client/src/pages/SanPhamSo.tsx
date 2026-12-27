import { AppHeader } from "@/components/AppHeader";

// App "Sản phẩm số" — the original standalone page, served as a static file
// from client/public/san-pham-so/ and embedded here in a full-height iframe.
// It keeps its own welcome screen, its 4 tabs and its localStorage data; this
// wrapper only adds a slim bar to get back to the menu.
export default function SanPhamSo() {
  return (
    <div className="flex h-full flex-col bg-background">
      <AppHeader title="Sản phẩm số" />
      <iframe
        title="Sản phẩm số"
        src="/san-pham-so/index.html"
        className="min-h-0 flex-1 border-0"
        allow="camera; microphone; clipboard-write; fullscreen"
      />
    </div>
  );
}
