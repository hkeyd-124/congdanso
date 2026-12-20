import { useCallback, useEffect, useRef, useState } from "react";

// Khung hiển thị game Bài tập (/bang-tin-bai-tap).
//
// Hai chế độ:
//  - "fit" (màn hình rộng): iframe đặt ở kích thước logic = khung / scale rồi thu
//    nhỏ bằng transform: scale() để màn chơi vừa trọn khung, không cuộn, không cắt chữ.
//  - "natural" (điện thoại / khung thấp): KHÔNG thu nhỏ. iframe rộng đúng bằng khung
//    để CSS responsive của game tự chuyển sang bố cục 1 cột, chữ đúng cỡ, và game
//    tự cuộn dọc bên trong. Tránh việc thu nhỏ cả bố cục desktop thành một "khung
//    lồng kính" nhỏ xíu nằm giữa màn hình điện thoại.
const MIN_SCALE = 0.3;
const MAX_SCALE = 1;
// Dưới ngưỡng này thì dùng bố cục gốc của game (không scale).
const NATURAL_MAX_W = 700;
const NATURAL_MAX_H = 480;

export function GameFrame({ src, title }: { src: string; title: string }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const moRef = useRef<MutationObserver | null>(null);
  const measuringRef = useRef(false);
  const lastRef = useRef({ scale: 1, w: 0, h: 0, natural: false });
  const [scale, setScale] = useState(1);
  const [logical, setLogical] = useState({ w: 0, h: 0 });
  const [natural, setNatural] = useState(false);

  const fit = useCallback(() => {
    const outer = outerRef.current;
    const frame = frameRef.current;
    if (!outer || !frame) return;
    const cw = outer.clientWidth;
    const ch = outer.clientHeight;
    if (cw <= 0 || ch <= 0) return;

    const doc = frame.contentDocument;
    if (!doc || !doc.documentElement) return;

    const mo = moRef.current;
    if (mo) mo.disconnect();
    measuringRef.current = true;

    const apply = (s: number) => {
      const w = cw / s;
      const h = ch / s;
      frame.style.width = `${w}px`;
      frame.style.height = `${h}px`;
      frame.style.transform = s === 1 ? "none" : `scale(${s})`;
      return { w, h };
    };

    const commit = (s: number, w: number, h: number, isNatural: boolean) => {
      if (mo) {
        mo.takeRecords();
        mo.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });
      }
      measuringRef.current = false;
      const prev = lastRef.current;
      if (
        prev.natural !== isNatural ||
        Math.abs(prev.scale - s) > 0.0005 ||
        Math.abs(prev.w - w) > 0.5 ||
        Math.abs(prev.h - h) > 0.5
      ) {
        lastRef.current = { scale: s, w, h, natural: isNatural };
        setScale(s);
        setLogical({ w, h });
        setNatural(isNatural);
      }
    };

    // Điện thoại / khung thấp: giữ nguyên kích thước thật, để game tự responsive.
    if (cw < NATURAL_MAX_W || ch < NATURAL_MAX_H) {
      const { w, h } = apply(1);
      commit(1, w, h, true);
      return;
    }

    // Màn chơi (#level) — phần chính là làm bài. Trang chủ dài hơn nên được phép
    // cuộn bên trong iframe; màn chơi thì phải vừa trọn khung.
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
    commit(s, w, h, false);
  }, []);

  useEffect(() => {
    const outer = outerRef.current;
    const frame = frameRef.current;
    if (!outer || !frame) return;

    let raf = 0;
    const schedule = () => {
      if (measuringRef.current) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => requestAnimationFrame(fit));
    };

    const onLoad = () => {
      schedule();
      const doc = frame.contentDocument;
      if (doc) {
        moRef.current?.disconnect();
        const mo = new MutationObserver(schedule);
        mo.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });
        moRef.current = mo;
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
      moRef.current?.disconnect();
      moRef.current = null;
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
      data-mode={natural ? "natural" : "fit"}
      data-scale={scale.toFixed(3)}
      data-logical={`${Math.round(logical.w)}x${Math.round(logical.h)}`}
      className={
        natural
          ? "relative min-h-0 w-full flex-1 overflow-hidden bg-transparent"
          : "relative min-h-0 w-full flex-1 overflow-hidden rounded-3xl border border-[var(--chat-line)] bg-white"
      }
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
          display: "block",
          transformOrigin: "top left",
          transform: scale === 1 ? "none" : `scale(${scale})`,
          width: logical.w || "100%",
          height: logical.h || "100%",
        }}
      />
    </div>
  );
}
