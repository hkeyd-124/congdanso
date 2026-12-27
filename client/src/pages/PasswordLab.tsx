import { AppHeader } from "@/components/AppHeader";

// App "Phòng thí nghiệm bảo mật" (Password Lab) — a standalone page served as a
// static file from client/public/password-lab/ and embedded here in a
// full-height iframe. It keeps its own screens, points and badges; this wrapper
// only adds a slim bar to get back to the menu.
export default function PasswordLab() {
  return (
    <div className="flex h-full flex-col bg-background">
      <AppHeader title="Phòng thí nghiệm bảo mật" />
      <iframe
        title="Phòng thí nghiệm bảo mật"
        src="/password-lab/index.html"
        className="min-h-0 flex-1 border-0"
        allow="fullscreen"
      />
    </div>
  );
}
