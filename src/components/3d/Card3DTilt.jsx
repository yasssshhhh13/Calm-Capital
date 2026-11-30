import React, { useRef, useState, useEffect } from "react";

/**
 * Card3DTilt
 * Lightweight, butter-smooth hover tilt wrapper.
 * Zero idle GPU layers: applies 3D transform ONLY while actively hovered and
 * clears all inline transforms on pointer leave to keep scrolling at 120 FPS.
 */
export default function Card3DTilt({
  children,
  className = "",
  maxTilt = 5,
  glare = false,
  scale = 1.01,
  onClick,
  style = {}
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const isTouch =
      (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
      (typeof window !== "undefined" && "ontouchstart" in window) ||
      (typeof window !== "undefined" && window.innerWidth < 768);
    setIsTouchDevice(Boolean(isTouch));
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (isTouchDevice || maxTilt === 0) {
    return (
      <div onClick={onClick} className={className} style={style}>
        {children}
      </div>
    );
  }

  const handlePointerMove = (e) => {
    if (e.pointerType === "touch" || !cardRef.current || rafRef.current) return;
    const clientX = e.clientX;
    const clientY = e.clientY;

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const rotX = (((y - rect.height / 2) / (rect.height / 2)) * -maxTilt).toFixed(2);
      const rotY = (((x - rect.width / 2) / (rect.width / 2)) * maxTilt).toFixed(2);
      el.style.transform = `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale3d(${scale}, ${scale}, 1)`;
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cardRef.current) {
      cardRef.current.style.transform = "";
    }
  };

  return (
    <div
      ref={cardRef}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative transition-transform duration-200 ease-out ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}
