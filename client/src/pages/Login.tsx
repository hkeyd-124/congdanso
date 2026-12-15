import { useState, type FormEvent } from "react";
import { Link, Redirect } from "wouter";
import { useAuth } from "@/_core/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Login for the Nhắn tin sub-app. The student signs in with their LOGIN NAME
// (not an email) — the auth hook's `email` field carries the name, and the
// server maps it to the synthetic address.
export default function Login() {
  const { login, user } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập chưa được, em thử lại nhé.");
    } finally {
      setBusy(false);
    }
  }

  if (user) return <Redirect to="/nhan-tin" />;

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center p-6">
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="font-display text-2xl">Chào em quay lại!</CardTitle>
          <CardDescription>Đăng nhập để nhắn tin với bạn bè.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Tên đăng nhập</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mật khẩu</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full rounded-full" disabled={busy}>
              {busy ? "Đang vào…" : "Đăng nhập"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Chưa có tài khoản?{" "}
            <Link to="/nhan-tin/dang-ky">
              <a className="font-semibold text-primary underline">Tạo tài khoản</a>
            </Link>
          </p>
          <p className="mt-2 text-center text-sm">
            <Link to="/">
              <a className="text-muted-foreground underline">← Về menu</a>
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
