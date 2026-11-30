import React, { useEffect, useRef } from "react";

/**
 * AutoPauseVideo
 * Hardware-friendly video wrapper that automatically pauses playback when
 * scrolled outside the viewport, freeing GPU/CPU decode bandwidth for
 * 120 FPS butter-smooth scrolling across the rest of the page.
 */
export default function AutoPauseVideo({
  src,
  poster,
  className = "",
  preload = "metadata",
  ...rest
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const p = el.play();
            if (p && typeof p.catch === "function") p.catch(() => {});
          } else {
            if (!el.paused) el.pause();
          }
        }
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={videoRef}
      autoPlay
      loop
      muted
      playsInline
      preload={preload}
      poster={poster}
      src={src}
      className={className}
      {...rest}
    />
  );
}
