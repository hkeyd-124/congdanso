import { useState, type FormEvent } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useAuth } from "@/_core/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Signup for the Nhắn tin sub-app: a login name + password, NO email and NO
// verification. The only thing blocked is a login name someone already uses.
export default function Signup() {
  const { signup, user } = useAuth();
  // Shared by /nhan-tin/dang-ky and /bang-tin/dang-ky — the prefix decides
  // which sub-app the student lands in after creating the account.
  const [location] = useLocation();
  const prefix = location.startsWith("/bang-tin") ? "/bang-tin" : "/nhan-tin";
  const appName = prefix === "/bang-tin" ? "Bảng tin" : "Nhắn tin";
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signup(username.trim(), password, displayName.trim() || username.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tạo tài khoản chưa được, em thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  if (user) return <Redirect to={prefix} />;

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2">
        <Link to="/">
          <a className="rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">
            ← Về menu
          </a>
        </Link>
        <span className="text-sm font-semibold text-muted-foreground">{appName}</span>
      </div>
      <main className="mx-auto flex w-full min-h-0 max-w-sm flex-1 flex-col justify-center p-6">
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="font-display text-2xl">Tạo tài khoản</CardTitle>
          <CardDescription>Chỉ cần một tên đăng nhập và mật khẩu — không cần email.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => { void onSubmit(event); }} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Tên đăng nhập</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="vd: HuyenMy1611"
                autoComplete="username"
                minLength={3}
                maxLength={20}
                required
              />
              <p className="text-xs text-muted-foreground">3–20 ký tự: chữ, số, dấu chấm, gạch dưới, gạch ngang.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="displayName">Tên hiển thị</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="vd: Huyền My"
                maxLength={40}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mật khẩu</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
              />
              <p className="text-xs text-muted-foreground">Ít nhất 6 ký tự.</p>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              {busy ? "Đang tạo…" : "Tạo tài khoản"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Đã có tài khoản?{" "}
            <Link to={`${prefix}/dang-nhap`}>
              <a className="font-semibold text-primary underline">Đăng nhập</a>
            </Link>
          </p>
        </CardContent>
      </Card>
      </main>
    </div>
  );
}
