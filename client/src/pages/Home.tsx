import { Link } from "wouter";
import { APPS } from "@/lib/apps";
import { useAuth } from "@/_core/useAuth";

// The public home menu. NO account required — anyone with the link sees it.
// The list of sub-apps comes from APPS in lib/apps.ts: adding an entry there
// adds a card here.
export default function Home() {
  const { user } = useAuth();

  return (
    <main className="min-h-full bg-background">
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <header className="mb-10 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-primary">
            Khu học tập
          </p>
          <h1 className="font-display text-4xl font-extrabold leading-tight text-foreground sm:text-5xl">
            Hôm nay em muốn làm gì?
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground sm:text-lg">
            Chọn một mục để bắt đầu. Không cần đăng nhập — chỉ mục Nhắn tin mới cần tài khoản.
          </p>
        </header>

        <div className="grid gap-5 sm:grid-cols-2">
          {APPS.map((app) => (
            <Link key={app.slug} to={app.route}>
              <a
                className="group flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid={`app-card-${app.slug}`}
              >
                <div
                  className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl"
                  style={{ backgroundColor: `${app.color}1f` }}
                  aria-hidden="true"
                >
                  {app.emoji}
                </div>
                <h2 className="font-display text-2xl font-bold text-foreground">{app.title}</h2>
                <p className="mt-1 flex-1 text-sm text-muted-foreground">{app.subtitle}</p>
                <div className="mt-5 flex items-center justify-between">
                  <span
                    className="rounded-full px-3 py-1 text-xs font-semibold"
                    style={{ backgroundColor: `${app.color}1f`, color: app.color }}
                  >
                    {app.needsAccount ? "Cần tài khoản" : "Không cần đăng nhập"}
                  </span>
                  <span className="text-sm font-semibold text-primary transition-transform group-hover:translate-x-1">
                    Mở →
                  </span>
                </div>
              </a>
            </Link>
          ))}
        </div>

        <footer className="mt-12 text-center text-sm text-muted-foreground">
          {user ? (
            <span>
              Em đang đăng nhập với tên <strong className="text-foreground">{user.name ?? user.email}</strong>.
            </span>
          ) : (
            <span>Chúc em học vui!</span>
          )}
        </footer>
      </div>
    </main>
  );
}
