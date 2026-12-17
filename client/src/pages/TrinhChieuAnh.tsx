import { Link } from "wouter";

// Entry point of the "Trình chiếu ảnh" sub-app: pick a flow.
//
// The two flows are deliberately separate ROUTES, not tabs, because they are
// used on two different devices at the same time — the projector on the big
// screen, the phone in a student's hand. A route can be opened twice.
export default function TrinhChieuAnh() {
  return (
    <main className="min-h-full bg-background">
      <div className="mx-auto max-w-3xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <Link to="/">
          <a className="inline-block rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-accent">
            ← Về menu
          </a>
        </Link>

        <header className="mt-6 mb-8 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-primary">
            Trình chiếu ảnh
          </p>
          <h1 className="font-display text-3xl font-extrabold leading-tight text-foreground sm:text-4xl">
            Cả lớp gửi ảnh lên một màn hình chung, trong vài giây.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground">
            Một bên mở phòng chiếu và đọc mã 4 số. Cả lớp nhập mã đó để gửi ảnh lên màn hình lớn.
          </p>
        </header>

        <div className="grid gap-5 sm:grid-cols-2">
          <Link to="/trinh-chieu-anh/chieu">
            <a
              className="group flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="flow-chieu"
            >
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#3B6FE0]/12 text-3xl" aria-hidden="true">
                📽️
              </div>
              <h2 className="font-display text-2xl font-bold text-foreground">Luồng Chiếu</h2>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">
                Dành cho người điều hành. Mở phòng chiếu, đọc mã 4 số cho cả lớp, và xem ảnh hiện lên
                màn hình.
              </p>
              <span className="mt-5 text-sm font-semibold text-primary transition-transform group-hover:translate-x-1">
                Mở phòng chiếu →
              </span>
            </a>
          </Link>

          <Link to="/trinh-chieu-anh/nap">
            <a
              className="group flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="flow-nap"
            >
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0E9C86]/12 text-3xl" aria-hidden="true">
                📤
              </div>
              <h2 className="font-display text-2xl font-bold text-foreground">Luồng Nạp</h2>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">
                Dành cho học sinh và khách mời. Nhập mã 4 số rồi bấm dấu cộng để gửi ảnh lên màn hình.
              </p>
              <span className="mt-5 text-sm font-semibold text-primary transition-transform group-hover:translate-x-1">
                Gửi ảnh →
              </span>
            </a>
          </Link>
        </div>
      </div>
    </main>
  );
}
