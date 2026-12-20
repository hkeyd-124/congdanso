import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Auto-scale frame for the Bảng tin sub-app.
//
// The frame is locked to the viewport (100dvh, no page scrollbar). Inside it
// the page is laid out at a width of viewport/zoom and scaled with CSS `zoom`
// so that:
//   - a short page (login / signup) grows to fill the screen (no dead space),
//   - a page that only slightly overflows (e.g. signup in landscape) shrinks
//     just enough to fit (no page scroll, no clipped text),
//   - a long page (the feed) keeps zoom 1 and scrolls inside its own area.
//
// Re-measures on resize, orientationchange and visualViewport changes.
const MAX_GROW = 1.25;
const SHRINK_LIMIT = 1.8;

export function AutoScale({ children }: { children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    let raf = 0;
    const measure = () => {
      const vw = outer.clientWidth;
      const vh = outer.clientHeight;
      if (vw <= 0 || vh <= 0) return;

      // Measure at zoom 1 and full viewport width.
      inner.style.zoom = "1";
      inner.style.width = `${vw}px`;
      inner.style.height = `${vh}px`;

      // A page with its own scrollable area (the feed, the profile) is a long
      // page: keep zoom 1 and let it scroll inside that area.
      const hasInnerScroll = Array.from(inner.querySelectorAll<HTMLElement>("*")).some(
        (el) => {
          const oy = getComputedStyle(el).overflowY;
          return (
            (oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 2
          );
        },
      );

      // Trang có khung game Bài tập (GameFrame) tự lo việc co giãn bên trong:
      // không zoom cả trang, nếu không game sẽ bị thu nhỏ thành một khung lồng
      // kính nằm giữa màn hình điện thoại.
      const hasGameFrame = !!inner.querySelector("[data-gameframe]");

      let z = 1;
      if (!hasInnerScroll && !hasGameFrame) {
        // Short page: measure its natural height and fit it to the viewport.
        inner.style.height = "auto";
        const natural = inner.scrollHeight;
        if (natural <= 0) return;
        if (natural <= vh) {
          z = Math.min(MAX_GROW, vh / natural);
        } else if (natural <= vh * SHRINK_LIMIT) {
          z = vh / natural;
        }
      }
      z = Math.max(0.5, Math.min(MAX_GROW, z));

      inner.style.zoom = String(z);
      inner.style.width = `${vw / z}px`;
      inner.style.height = `${vh / z}px`;
      setZoom(z);
      setSize({ w: vw, h: vh });
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };

    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(outer);
    // Content arrives after the first paint (feed, profile, error messages):
    // re-measure when the subtree changes so a long page is not zoomed.
    const mo = new MutationObserver(schedule);
    mo.observe(inner, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      data-autoscale="1"
      data-zoom={zoom.toFixed(3)}
      data-size={`${size.w}x${size.h}`}
      style={{
        width: "100vw",
        height: "100dvh",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <div
        ref={innerRef}
        style={{
          width: "100%",
          height: "100%",
          overflow: "hidden",
        }}
      >
        {children}
      </div>
    </div>
  );
}
