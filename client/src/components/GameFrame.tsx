import { useCallback, useEffect, useRef, useState } from "react";

// Khung hiển thị game Bài tập (/bang-tin-bai-tap) tự co giãn cho vừa màn hình.
//
// Cách làm: iframe được đặt ở kích thước "logic" = khung / scale, rồi thu nhỏ
// bằng CSS transform: scale(scale). Nhờ vậy game bên trong luôn có đủ chỗ
// (không sinh thanh cuộn, không cắt chữ) và toàn bộ nội dung nằm gọn trong
// khung. Không bao giờ phóng to quá 1.0 (không làm chữ to bất thường).
const MIN_SCALE = 0.35;
const MAX_SCALE = 1;

export function GameFrame({ src, title }: { src: string; title: string }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [logical, setLogical] = useState({ w: 0, h: 0 });

  const fit = useCallback(() => {
    const outer = outerRef.current;
    const frame = frameRef.current;
    if (!outer || !frame) return;
    const cw = outer.clientWidth;
    const ch = outer.clientHeight;
    if (cw <= 0 || ch <= 0) return;

    const doc = frame.contentDocument;
    if (!doc || !doc.documentElement) return;

    const apply = (s: number) => {
      const w = cw / s;
      const h = ch / s;
      frame.style.width = `${w}px`;
      frame.style.height = `${h}px`;
      frame.style.transform = `scale(${s})`;
      return { w, h };
    };

    // Đo màn chơi (#level) — phần chính là làm bài. Trang chủ dài hơn nên
    // được phép cuộn bên trong iframe; màn chơi thì phải vừa trọn khung.
    const levelEl = doc.getElementById("level");
    const homeEl = doc.getElementById("home");
    const fits = (s: number) => {
      const { w, h } = apply(s);
      const de = doc.documentElement;
      const body = doc.body;
      if (levelEl) {
        const wasLevelHidden = levelEl.hidden;
        const wasHomeHidden = homeEl ? homeEl.hidden : true;
        levelEl.hidden = false;
        if (homeEl) homeEl.hidden = true;
        const lh = Math.max(levelEl.scrollHeight, levelEl.getBoundingClientRect().height);
        const lw = Math.max(levelEl.scrollWidth, levelEl.getBoundingClientRect().width);
        levelEl.hidden = wasLevelHidden;
        if (homeEl) homeEl.hidden = wasHomeHidden;
        return lh <= h + 1 && lw <= w + 1;
      }
      const sh = Math.max(de.scrollHeight, body ? body.scrollHeight : 0);
      const sw = Math.max(de.scrollWidth, body ? body.scrollWidth : 0);
      return sh <= h + 1 && sw <= w + 1;
    };

    let s = MAX_SCALE;
    if (!fits(MAX_SCALE)) {
      let lo = MIN_SCALE;
      let hi = MAX_SCALE;
      if (!fits(lo)) {
        s = lo;
      } else {
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid;
          else hi = mid;
        }
        s = lo;
      }
    }
    const { w, h } = apply(s);
    setScale(s);
    setLogical({ w, h });
  }, []);

  useEffect(() => {
    const outer = outerRef.current;
    const frame = frameRef.current;
    if (!outer || !frame) return;

    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => requestAnimationFrame(fit));
    };

    const onLoad = () => {
      schedule();
      const doc = frame.contentDocument;
      if (doc) {
        const mo = new MutationObserver(schedule);
        mo.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });
        (frame as unknown as { __mo?: MutationObserver }).__mo = mo;
      }
    };

    frame.addEventListener("load", onLoad);
    if (frame.contentDocument?.readyState === "complete") onLoad();

    const ro = new ResizeObserver(schedule);
    ro.observe(outer);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      frame.removeEventListener("load", onLoad);
      (frame as unknown as { __mo?: MutationObserver }).__mo?.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, [fit]);

  return (
    <div
      ref={outerRef}
      data-gameframe="1"
      data-scale={scale.toFixed(3)}
      data-logical={`${Math.round(logical.w)}x${Math.round(logical.h)}`}
      className="relative min-h-0 w-full flex-1 overflow-hidden rounded-3xl border border-[var(--chat-line)] bg-white"
    >
      <iframe
        ref={frameRef}
        title={title}
        src={src}
        allow="fullscreen"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          border: 0,
          transformOrigin: "top left",
          transform: `scale(${scale})`,
          width: logical.w || "100%",
          height: logical.h || "100%",
        }}
      />
    </div>
  );
}
