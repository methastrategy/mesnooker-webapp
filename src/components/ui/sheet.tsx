"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Bottom sheet drawer (mobile-bottom / desktop-right).
 *
 *  NOTE (2026-09): deliberately NOT wrapped in AnimatePresence. The exit pass
 *  of AnimatePresence keeps the fixed backdrop mounted at opacity 0 while it
 *  waits for a spring exit that may never fire on a client-side route swap —
 *  leaving an invisible full-screen click-eater that makes every tap "do
 *  nothing". Conditional render + entrance animation only: closing unmounts
 *  instantly, which is the reliable behaviour. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  side = "bottom",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  side?: "bottom" | "right" | "dialog";
}) {
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const headingId = React.useId();
  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const buttons = () => Array.from(dialog?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    ) ?? []);
    buttons()[0]?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "Tab") {
        const items = buttons();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      previous?.focus();
    };
  }, [open, onClose]);

  if (side === "dialog") {
    if (!open || typeof document === "undefined") return null;
    return createPortal(
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? headingId : undefined}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="flex max-h-[min(90dvh,48rem)] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-border bg-card shadow-2xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-3 sm:px-6">
            <h2 id={headingId} className="text-lg font-bold text-foreground">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground active:bg-surface/80 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer">
              <X size={19} />
            </button>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">{children}</div>
        </motion.div>
      </div>,
      document.body
    );
  }
  return (
    <>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        />
      )}
      {open && (
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? headingId : undefined}
          className={cn(
            "fixed z-50 glass-strong flex flex-col border-border/80 shadow-2xl backdrop-blur-2xl overscroll-contain",
            side === "bottom"
              ? "inset-x-0 bottom-0 max-h-[88dvh] max-h-[88vh] rounded-t-[24px] border-t pb-safe"
              : "top-0 right-0 h-full w-full max-w-md rounded-l-[24px] border-l"
          )}
          initial={side === "bottom" ? { y: "100%" } : { x: "100%" }}
          animate={side === "bottom" ? { y: 0 } : { x: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 32 }}
        >
          {/* Mobile Top Drag Indicator */}
          {side === "bottom" && (
            <div className="mx-auto mt-2.5 mb-0.5 h-1 w-10 rounded-full bg-muted-foreground/35 shrink-0" />
          )}

          <div className="flex items-center justify-between border-b border-border/70 px-4 sm:px-6 py-3">
            <h3 id={headingId} className="text-sm sm:text-base font-bold text-foreground font-mono tracking-tight">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border/80 bg-surface/80 text-muted-foreground hover:bg-card hover:text-foreground active:bg-surface focus-visible:outline-2 focus-visible:outline-ring transition-colors cursor-pointer shadow-xs"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-6 pt-3 pb-8">{children}</div>
        </motion.div>
      )}
    </>
  );
}
