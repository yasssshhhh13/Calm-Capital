import React, { useEffect, useRef, useState } from "react";

/**
 * AutoPauseVideo
 * Smooth-scroll friendly background video:
 *  - the file is not requested until the video is near the viewport,
 *  - playback (and therefore decoding) only starts once scrolling has paused,
 *    so fetching/decoding never competes with an active scroll,
 *  - it pauses again as soon as it leaves the viewport.
 */
let lastScrollAt = 0;
let scrollListening = false;
function trackScroll() {
  if (scrollListening || typeof window === "undefined") return;
  scrollListening = true;
  const mark = () => { lastScrollAt = performance.now(); };
  ["scroll", "wheel", "touchmove"].forEach((e) => window.addEventListener(e, mark, { capture: true, passive: true }));
}

const SETTLE_MS = 350;

export default function AutoPauseVideo({
  src,
  poster,
  className = "",
  preload = "none",
  ...rest
}) {
  const videoRef = useRef(null);
  const [armed, setArmed] = useState(false);
  const visibleRef = useRef(false);

  const playNow = () => {
    const v = videoRef.current;
    if (!v || !visibleRef.current || !v.getAttribute("src")) return;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  };

  // Once the source is attached (after React commits), start playback.
  useEffect(() => { if (armed) playNow(); }, [armed]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") { setArmed(true); return undefined; }
    trackScroll();

    let timer = 0;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const tryPlay = () => {
      clearTimeout(timer);
      if (!visibleRef.current || reduceMotion) return;
      const since = performance.now() - lastScrollAt;
      if (since < SETTLE_MS) { timer = setTimeout(tryPlay, SETTLE_MS - since + 20); return; }
      setArmed(true);
      playNow(); // no-op on first arm (src not yet attached); the effect above handles that
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibleRef.current = entry.isIntersecting;
          if (entry.isIntersecting) tryPlay();
          else { clearTimeout(timer); if (!el.paused) el.pause(); }
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, []);

  return (
    <video
      ref={videoRef}
      loop
      muted
      playsInline
      preload={armed ? "auto" : preload}
      poster={poster}
      src={armed ? src : undefined}
      className={className}
      {...rest}
    />
  );
}
