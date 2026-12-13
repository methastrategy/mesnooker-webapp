"use client";

import * as React from "react";
import type { BallColor } from "@/types";
import { BALL_HEX, BALL_NAME, BALL_ORDER, COLOUR_ORDER } from "@/lib/rules";
import { SnookerBall } from "@/components/ui/snooker-ball";
import { cn } from "@/lib/utils";

/** Live ball pad: always renders all 7 balls in a stable single row so the
 *  container never shifts or jumps between red/colour phases. */
export function BallPad({
  legal,
  ballValues,
  onPot,
  onBlackSpecial,
  showCount,
  clearingColours,
}: {
  legal: BallColor[];
  ballValues: Record<BallColor, number>;
  onPot: (ball: BallColor) => void;
  onBlackSpecial?: () => void;
  showCount?: (ball: BallColor) => number;
  /** true once all reds are gone; only the exact next colour is legal */
  clearingColours?: boolean;
}) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);

  const updateScrollHints = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  React.useEffect(() => {
    updateScrollHints();
    const el = scrollRef.current;
    if (!el) return;
    window.addEventListener("resize", updateScrollHints);
    return () => window.removeEventListener("resize", updateScrollHints);
  }, [updateScrollHints, legal]);

  if (!legal.length) {
    return (
      <div className="rounded-2xl border border-dashed border-border/80 bg-surface/60 py-6 text-center text-sm text-muted-foreground shadow-sm">
        No legal shots right now.
      </div>
    );
  }
  const legalSet = new Set(legal);
  return (
    <div className="relative mx-auto w-full max-w-3xl select-none rounded-[18px] border border-[#446451] bg-[#132a1c] p-1.5 min-[380px]:p-2.5 sm:p-4">
      {clearingColours ? (
        /* Pro HUD Clear Rack Tracker */
        <div className="relative mb-2 flex items-center justify-center gap-1.5 sm:gap-3 rounded-full bg-card/70 border border-border/60 p-1.5 shadow-inner">
          {COLOUR_ORDER.map((c, i) => {
            const onNow = legalSet.has(c);
            const done = showCount ? showCount(c) === 0 : false;
            return (
              <div key={c} className="flex flex-col items-center gap-0.5">
                <span
                  className={cn(
                    "flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] font-mono font-bold transition-all",
                    onNow ? "ring-2 ring-primary ring-offset-1 ring-offset-surface scale-110" : "opacity-40"
                  )}
                  style={{ background: BALL_HEX[c], color: c === "yellow" ? "#000" : "#fff" }}
                >
                  {i + 1}
                </span>
                <span
                  className={cn(
                    "text-[9px] font-mono leading-none",
                    onNow ? "font-bold text-foreground" : done ? "text-muted-foreground/50 line-through" : "text-muted-foreground"
                  )}
                >
                  {BALL_NAME[c]}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="relative w-full overflow-hidden">
        {/* Left fade hint when scrolled horizontally on compact screens */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-0 top-0 bottom-0 w-6 bg-gradient-to-r from-surface via-surface/80 to-transparent z-10 transition-opacity duration-200 sm:hidden",
            canScrollLeft ? "opacity-100" : "opacity-0"
          )}
        />
        {/* Right fade hint for horizontal scrolling on 320px-375px screens */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-surface via-surface/85 to-transparent z-10 transition-opacity duration-200 sm:hidden",
            canScrollRight ? "opacity-100" : "opacity-60"
          )}
        />

        <div
          ref={scrollRef}
          onScroll={updateScrollHints}
          className="w-full overflow-x-auto no-scrollbar py-0.5"
        >
          <div className="mx-auto grid w-full max-w-[480px] grid-cols-4 min-[360px]:grid-cols-7 landscape:grid-cols-4 lg:grid-cols-7 items-start gap-y-2 px-0.5">
            {BALL_ORDER.map((c) => {
              const isLegal = legalSet.has(c);
              const value = ballValues[c];
              const left = showCount ? showCount(c) : 0;
              return (
                <div key={c} className="relative flex flex-col items-center gap-1 shrink-0">
                  <SnookerBall
                    color={c}
                    size={44}
                    value={value}
                    disabled={!isLegal || left <= 0}
                    selected={isLegal}
                    onClick={() => onPot(c)}
                  />
                  {c === "black" && isLegal && left > 0 && onBlackSpecial && (
                    <button type="button" onClick={onBlackSpecial} aria-label="Black ball special multiplier" className="min-h-11 min-w-11 rounded-xl border border-amber-400/50 text-amber-300 font-bold focus-visible:outline-2 focus-visible:outline-primary">☆ ×</button>
                  )}
                  <div className="flex items-center justify-center gap-0.5 rounded-full bg-card/90 px-1.5 min-[420px]:px-2 py-0.5 border border-border/80 shadow-xs">
                    <span className="text-[9px] sm:text-[10px] font-semibold text-foreground/85 leading-tight hidden min-[420px]:inline">
                      {BALL_NAME[c]}
                    </span>
                    {left > 0 ? (
                      <span className="font-mono text-[9px] font-bold text-muted-foreground">×{left}</span>
                    ) : (
                      <span className="font-mono text-[9px] font-bold text-destructive">0</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
