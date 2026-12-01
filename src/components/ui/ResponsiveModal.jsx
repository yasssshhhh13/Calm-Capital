import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Mobile-first modal used by the Forex journal (and reusable elsewhere).
 *
 * - Rendered through a portal on <body>, so transformed / 3D parents can't
 *   turn `position: fixed` into "fixed to the parent" (which clipped the old
 *   modals under the site header).
 * - Phone: bottom sheet. ≥ sm: centered dialog.
 * - Header and footer never scroll away; only the body scrolls.
 * - Height follows window.visualViewport, so the sheet shrinks above the
 *   on-screen keyboard instead of being pushed off-screen.
 * - Locks page scroll, closes on Esc / backdrop tap.
 */
export default function ResponsiveModal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  headerActions,
  footer,
  children,
  maxWidth = "sm:max-w-lg",
  labelledBy = "responsive-modal-title",
}) {
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== "undefined" ? window.visualViewport?.height || window.innerHeight : 800
  );

  useEffect(() => {
    if (!open) return undefined;
    const vv = window.visualViewport;
    const update = () => setViewportH(vv?.height || window.innerHeight);
    update();
    vv?.addEventListener("resize", update);
    window.addEventListener("resize", update);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      vv?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-[1000] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
      style={{ height: viewportH }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`w-full ${maxWidth} flex flex-col bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-2xl rounded-t-3xl sm:rounded-3xl cc-modal-panel`}
        style={{ maxHeight: Math.round(viewportH * (viewportH < 640 ? 0.94 : 0.9)) }}
      >
        {/* Grab handle (phones) */}
        <div className="sm:hidden flex justify-center pt-2.5 shrink-0" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-white/15" />
        </div>

        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 sm:px-7 pt-3 sm:pt-6 pb-4 border-b border-slate-100 dark:border-white/10">
          <div className="flex items-start gap-3 min-w-0">
            {icon && <div className="shrink-0 mt-0.5">{icon}</div>}
            <div className="min-w-0">
              <h3
                id={labelledBy}
                className="text-[15px] sm:text-base font-black leading-snug text-slate-900 dark:text-white"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 -mr-1.5 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5">{children}</div>

        {/* Footer */}
        {footer && (
          <div
            className="shrink-0 px-5 sm:px-7 pt-3 border-t border-slate-100 dark:border-white/10 bg-white dark:bg-[#0B1528] rounded-b-none sm:rounded-b-3xl"
            style={{ paddingBottom: "max(0.875rem, env(safe-area-inset-bottom))" }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
