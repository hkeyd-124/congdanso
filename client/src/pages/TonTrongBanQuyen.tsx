import { AppHeader } from "@/components/AppHeader";

// App "Tôn trọng bản quyền" — a standalone page served as a static file from
// client/public/ton-trong-ban-quyen/ and embedded here in a full-height iframe.
// It keeps its own 3 tabs and its own state; this wrapper only adds a slim bar
// to get back to the menu.
export default function TonTrongBanQuyen() {
  return (
    <div className="flex h-full flex-col bg-background">
      <AppHeader title="Tôn trọng bản quyền" />
      <iframe
        title="Tôn trọng bản quyền"
        src="/ton-trong-ban-quyen/index.html"
        className="min-h-0 flex-1 border-0"
        allow="fullscreen"
      />
    </div>
  );
}
