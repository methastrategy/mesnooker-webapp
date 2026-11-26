"use client";

import { useState } from "react";
import { useGameStore } from "@/store/gameStore";
import { LiveMatch } from "@/components/game/LiveMatch";
import { FrameCompleteSummary } from "@/components/game/FrameSummary";
import { FramePauseSummary } from "@/components/game/FramePauseSummary";
import { MatchLanding } from "@/components/game/MatchLanding";
import type { ArchivedGame } from "@/types";

export default function MatchPage() {
  const session = useGameStore((s) => s.session);
  const frames = useGameStore((s) => s.frames);
  const startSession = useGameStore((s) => s.startSession);

  const [justFinished, setJustFinished] = useState<ArchivedGame | null>(null);

  // ─── No active session ───────────────────────────────────────────────────
  if (!session || frames.length === 0) {
    return (
      justFinished
        ? <FrameCompleteSummary game={justFinished} onNewGame={() => setJustFinished(null)} />
        : <MatchLanding onStart={startSession} />
    );
  }

  // ─── Between frames: last frame done, session continues ──────────────────
  const lastFrame = frames[frames.length - 1];
  if (lastFrame?.endedAt) {
    return (
      <div className="h-full w-full overflow-y-auto overscroll-contain pb-24 md:pb-12 pr-0.5 select-none [-webkit-overflow-scrolling:touch]">
        <FramePauseSummary onFinish={setJustFinished} />
      </div>
    );
  }

  // ─── Live frame ─────────────────────────────────────────────────────────
  return <LiveMatch />;
}
