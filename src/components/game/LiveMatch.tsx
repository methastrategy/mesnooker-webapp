"use client";

import * as React from "react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Sparkles, RotateCw } from "lucide-react";
import { Sheet } from "@/components/ui";
import { useGameStore, useActiveFrame, useRunningBalance } from "@/store/gameStore";
import { BallPad } from "@/components/game/BallPad";
import { TurnHeader } from "@/components/game/TurnHeader";
import { ClearRack } from "@/components/game/ClearRack";
import { ControlDock } from "@/components/game/ControlDock";
import { ActionToast } from "@/components/game/ActionToast";
import { FoulOptionsSheet } from "@/components/game/FoulOptionsSheet";
import {
  BALL_NAME,
  BLACK_MULTIPLIERS,
  awardsOpponentFoulPoints,
  isOnlyBlackLeft,
  BALL_ORDER,
  ballValue,
  BreakPhase,
  currentBreakCount,
  inferBreakPhase,
  legalBalls,
  getTableFoulValue,
  getMissValue,
  internationalFoulAward,
} from "@/lib/rules";
import type { BallColor, Player } from "@/types";
import { computeFrameMoney, mergeRunning } from "@/lib/money";

import { useWakeLock } from "@/hooks/useWakeLock";
import { playPotSound, playPenaltySound } from "@/lib/sound";

type ToastTone = "info" | "success" | "danger";

export function LiveMatch() {
  const frame = useActiveFrame();
  const running = useRunningBalance();
  const { isActive: wakeLockActive } = useWakeLock(true);
  const session = useGameStore((s) => s.session);
  const th = useGameStore((s) => s.locale === "th");
  const frames = useGameStore((s) => s.frames);
  const allEvents = useGameStore((s) => s.events);
  const players = useGameStore((s) => s.players);
  const configuredMode = useGameStore((s) => s.mode);
  const mode = frame?.mode ?? configuredMode;
  const ballCounts = useGameStore((s) => s.ballCounts);
  const shooterIndex = useGameStore((s) => s.shooterIndex);
  const sound = useGameStore((s) => s.sound);
  const haptics = useGameStore((s) => s.haptics);
  const customRules = useGameStore((s) => s.customRules);
  const startCounts = useGameStore((s) => s.startCounts);
  const canUndo = useGameStore((s) => s.undoStack.length > 0);
  const canRedo = useGameStore((s) => s.redoStack.length > 0);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const freeBallActive = useGameStore((s) => s.freeBallActive);

  const pot = useGameStore((s) => s.pot);
  const applyScoring = useGameStore((s) => s.applyScoring);
  const endTurn = useGameStore((s) => s.endTurn);
  const endFrame = useGameStore((s) => s.endFrame);
  const undo = useGameStore((s) => s.undo);
  const redo = useGameStore((s) => s.redo);
  const setFreeBall = useGameStore((s) => s.setFreeBall);
  const foulWithOptions = useGameStore((s) => s.foulWithOptions);
  const playAgain = useGameStore((s) => s.playAgain);
  const rerack = useGameStore((s) => s.rerack);
  const concede = useGameStore((s) => s.concede);

  const [moreOpen, setMoreOpen] = useState(false);
  const [foulOptionsOpen, setFoulOptionsOpen] = useState(false);
  const [blackSpecialOpen, setBlackSpecialOpen] = useState(false);
  const [escape, setEscape] = useState<{ kind: "miss" | "solve"; setterId: string } | null>(null);
  const [toast, setToast] = useState<{ id: number; msg: string; tone: ToastTone } | null>(null);

  const shooter = players[shooterIndex];
  const replayActive = mode === "balls" && frame?.replayVisit?.shooterId === shooter?.id && !!frame?.replayVisit;
  const replayCandidate = frame?.replayOffer?.requesterId === shooter?.id && !frame?.endedAt
    ? players.find(p => p.id === frame?.replayOffer?.shooterId) : undefined;
  const targetId = replayActive ? frame?.replayVisit?.requesterId : frame?.targetCycle?.[shooter?.id];
  const internationalScoring = !!frame?.internationalScoring;
  const awardsOpponent = awardsOpponentFoulPoints(internationalScoring, players.length);
  const targetName = players.find((p) => p.id === targetId)?.nickname;

  const events = useMemo(
    () => allEvents.filter((event) => event.frameId === frame?.id && !event.undone),
    [allEvents, frame?.id]
  );

  // Break engine: legal phase + consecutive break count for the current shooter
  const phase = inferBreakPhase(events, shooter?.id ?? "");
  const previousShooterId = [...events].reverse().find(e => e.type === "end_turn")?.playerId;
  const breakCount = currentBreakCount(events, shooter?.id ?? "");
  // When free ball is active, any colour remaining on the table can be nominated as a red
  const legal = useMemo(() => freeBallActive
    ? BALL_ORDER.filter((c) => c !== "red" && ballCounts[c] > 0)
    : legalBalls(phase, ballCounts), [freeBallActive, phase, ballCounts]);
  const foulPenalty = internationalScoring ? -internationalFoulAward(legal.length === 1 ? legal[0] : undefined) : getTableFoulValue(mode, ballCounts, customRules);
  const missPenalty = internationalScoring ? foulPenalty : getMissValue(mode, customRules);
  const canToggleFreeBall = !(mode === "balls" && replayActive);
  const liveBalances = frame && session && !frame.endedAt
    ? mergeRunning(running, computeFrameMoney({
      mode, players, scores: frame.scores, events, targetCycle: frame.targetCycle,
      moneyPer: session.moneyPer, moneyRate: session.moneyRate,
    }).net)
    : running;
  const blackSpecialAllowed = mode === "balls" && !freeBallActive && legal.includes("black") && !frame?.endedAt;
  const canPotBlackAndWhite = blackSpecialAllowed && isOnlyBlackLeft(ballCounts);
  const canStartBreak = phase === BreakPhase.COLOUR;
  const clearingColours = ballCounts.red === 0;
  const clearOrderLocked = clearingColours && phase === BreakPhase.RED_FIRST && !freeBallActive;
  const nextColour = clearOrderLocked ? legal[0] : undefined;

  const ballValues: Record<BallColor, number> = {
    red: ballValue("red", mode, internationalScoring ? null : customRules),
    yellow: ballValue("yellow", mode, internationalScoring ? null : customRules),
    green: ballValue("green", mode, internationalScoring ? null : customRules),
    brown: ballValue("brown", mode, internationalScoring ? null : customRules),
    blue: ballValue("blue", mode, internationalScoring ? null : customRules),
    pink: ballValue("pink", mode, internationalScoring ? null : customRules),
    black: ballValue("black", mode, internationalScoring ? null : customRules),
  };

  const handleHaptics = useCallback(() => {
    if (haptics && typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.([6]);
      } catch {}
    }
  }, [haptics]);

  const playSound = useCallback((type: "pot" | "penalty" = "pot") => {
    if (!sound) return;
    if (type === "pot") {
      playPotSound();
    } else {
      playPenaltySound();
    }
  }, [sound]);

  const tap = useCallback((type: "pot" | "penalty" = "pot") => {
    handleHaptics();
    playSound(type);
  }, [handleHaptics, playSound]);

  const nextShooter = useCallback((): Player | undefined => {
    if (players.length === 0) return undefined;
    const n = players.length;
    const current = useGameStore.getState();
    return current.players[current.shooterIndex] ?? players[(shooterIndex + 1) % n];
  }, [players, shooterIndex]);

  const onPot = useCallback((ball: BallColor) => {
    tap();
    pot(ball);
    const freshFrames = useGameStore.getState().frames;
    const freshFrame = freshFrames[freshFrames.length - 1];
    if (freshFrame?.endedAt) {
      if (haptics && typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { navigator.vibrate?.([20, 60, 20]); } catch {}
      }
      return;
    }
    const isFree = freeBallActive;
    setToast({
      id: Date.now(),
      msg: isFree ? `⭐ Free Ball ${BALL_NAME[ball]} (+1 pt)` : `${BALL_NAME[ball]} potted`,
      tone: isFree ? "success" : "info",
    });
  }, [tap, pot, haptics, freeBallActive]);

  const scoringAction = useCallback((kind: "foul" | "miss" | "solve", verb: string, value: string, tone: ToastTone) => {
    if (mode === "balls" && kind !== "foul" && !replayActive) {
      setEscape({ kind, setterId: previousShooterId && previousShooterId !== shooter?.id ? previousShooterId : "" });
      return;
    }
    if (internationalScoring && kind !== "solve" && legal.length > 1) {
      setFoulOptionsOpen(true);
      return;
    }
    tap("penalty");
    applyScoring(kind);
    const freshFrames = useGameStore.getState().frames;
    const freshFrame = freshFrames[freshFrames.length - 1];
    if (freshFrame?.endedAt) {
      if (haptics && typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { navigator.vibrate?.([20, 60, 20]); } catch {}
      }
      return;
    }
    const next = nextShooter();
    const latest = useGameStore.getState().events.filter(e => e.type !== "end_turn").at(-1);
    const effective = latest?.scoreRecipientId ? `+${latest.scoreDelta} → ${latest.targetName}` : latest?.points ?? value;
    setToast({ id: Date.now(), msg: `${verb} ${effective} · → ${next?.nickname ?? "next"}`, tone });
  }, [tap, applyScoring, haptics, nextShooter, internationalScoring, legal, mode, replayActive, previousShooterId, shooter?.id]);

  function recordEscape(kind: "foul" | "miss" | "solve", ball?: BallColor) {
    if (!escape?.setterId) return;
    tap(kind === "solve" ? "pot" : "penalty");
    if (ball) pot(ball, 1, escape.setterId);
    else applyScoring(kind, escape.setterId);
    setEscape(null);
  }

  const handleEndFrame = useCallback(() => {
    endFrame();
    if (haptics && typeof navigator !== "undefined" && "vibrate" in navigator) {
      try { navigator.vibrate?.([20, 40, 20]); } catch {}
    }
  }, [endFrame, haptics]);

  // Keyboard shortcuts for effortless PC match play with repeat guard and modal suppression
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.repeat) return; // Prevent key repeat flooding (BUG-04)
      if (moreOpen || foulOptionsOpen || settingsOpen || blackSpecialOpen || escape) return;
      if (e.defaultPrevented || e.altKey || e.isComposing) return;
      if (e.target instanceof Element && e.target.closest(
        "button, a, input, select, textarea, summary, [role='button'], [contenteditable='true']"
      )) return;
      const undoShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z";
      if ((e.ctrlKey || e.metaKey) && !undoShortcut) return;

      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        tap();
        endTurn();
        setToast({ id: Date.now(), msg: `→ ${nextShooter()?.nickname ?? "next"}`, tone: "info" });
      } else if (e.key === "u" || e.key === "U" || undoShortcut) {
        if (canUndo) {
          e.preventDefault();
          tap();
          undo();
          setToast({ id: Date.now(), msg: "↺ Undone", tone: "info" });
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        scoringAction("foul", "Foul", String(foulPenalty), "danger");
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        if (!replayActive) scoringAction("miss", "Snooker miss", String(missPenalty), "danger");
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        if (!replayActive) scoringAction("solve", "Solve", "+1", "success");
      } else if (e.key === "r" || e.key === "R") {
        if (legal.includes("red")) {
          e.preventDefault();
          onPot("red");
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canUndo, endTurn, undo, mode, legal, nextShooter, onPot, scoringAction, tap, moreOpen, foulOptionsOpen, settingsOpen, blackSpecialOpen, escape, replayActive, foulPenalty, missPenalty]);

  if (!frame || !session || !shooter) {
    return (
      <div className="mx-auto flex w-full max-w-5xl xl:max-w-6xl 2xl:max-w-7xl h-full items-center justify-center">
        <div className="glass p-8 text-center text-muted-foreground rounded-2xl">
          No active session. Start one from the dashboard.
        </div>
      </div>
    );
  }

  // clear-the-table "done" set (colours already potted, in official order)
  const startC = startCounts;
  const clearDone: Record<BallColor, boolean> = {
    red: false, yellow: false, green: false, brown: false, blue: false, pink: false, black: false,
  };
  BALL_ORDER.forEach((c) => {
    clearDone[c] = (startC?.[c] ?? ballCounts[c]) - ballCounts[c] > 0;
  });

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col overflow-y-auto overscroll-contain">
      {/* ══════════ MATCH COCKPIT CONTAINER (ZERO SCROLL IN BOTH ORIENTATIONS) ══════════ */}
      <div className="flex min-h-full flex-col gap-3 sm:gap-4 landscape:grid landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] landscape:items-center">
        
        {/* Top in Portrait / Left Column in Landscape: Scoreboard Podium */}
        <div className="w-full shrink-0 landscape:h-full landscape:flex landscape:flex-col landscape:justify-center">
          <TurnHeader
            shooter={shooter}
            targetName={targetName}
            activeTargetId={targetId}
            replayActive={replayActive}
            breakCount={breakCount}
            runningMoney={liveBalances[shooter?.id] ?? 0}
            isClearing={clearOrderLocked}
            clearingLabel={nextColour ? BALL_NAME[nextColour] : undefined}
            players={players}
            shooterIndex={shooterIndex}
            scores={frame.scores}
            runningBalances={liveBalances}
            canStartBreak={canStartBreak}
            frames={frames}
            targetCycle={frame?.targetCycle}
            wakeLockActive={wakeLockActive}
          />
        </div>

        {/* Middle & Bottom in Portrait / Right Column in Landscape: Ball Rack & Big Control Deck */}
        <div className="w-full flex min-w-0 flex-col gap-2 sm:gap-3 landscape:h-full landscape:justify-center">
          
          {/* Active Free Ball Glow Banner */}
          {freeBallActive && (
            <div className="w-full rounded-2xl border border-amber-400/80 bg-amber-500/20 px-3 py-1.5 flex items-center justify-between gap-2 text-amber-300 animate-pulse shadow-md">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-amber-400 shrink-0" />
                <span className="text-xs font-black tracking-wide">
                  FREE BALL ACTIVE: เลือกตบสีใดก็ได้ มีค่าเท่ากับลูกแดง (+1)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFreeBall(false)}
                className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-black/40 hover:bg-black/70 border border-white/20 text-foreground cursor-pointer"
              >
                ยกเลิก (Cancel)
              </button>
            </div>
          )}

          {/* THE TABLE / BALL RACK ARENA */}
          <div className="w-full shrink-0">
            {clearOrderLocked ? (
              <ClearRack done={clearDone} nextColour={nextColour} ballValues={ballValues} onPot={onPot} onBlackSpecial={blackSpecialAllowed ? () => setBlackSpecialOpen(true) : undefined} />
            ) : (
              <BallPad
                legal={legal}
                ballValues={ballValues}
                onPot={onPot}
                onBlackSpecial={blackSpecialAllowed ? () => setBlackSpecialOpen(true) : undefined}
                showCount={(c) => ballCounts[c]}
                clearingColours={clearOrderLocked}
              />
            )}
          </div>

          {replayCandidate && (
            <button type="button" onClick={() => { tap(); playAgain(); }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/10 px-3 font-bold text-primary">
              <RotateCw size={18} /> ให้ {replayCandidate.nickname} แทงต่อ
            </button>
          )}
          {replayActive && (
            <div role="status" className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-300">
              {shooter.nickname} แทงแทน · ได้เสียกับ {targetName} · จบตาคืน {targetName}
            </div>
          )}
          {/* THE PRO CONTROL DECK — LARGE TACTILE COMMAND KEYS */}
          <div className="w-full shrink-0">
            <ControlDock
              mode={mode}
              foulPenalty={foulPenalty}
              missPenalty={missPenalty}
              internationalScoring={internationalScoring}
              awardsOpponent={awardsOpponent}
              replayActive={replayActive}
              canPlayAgain={!!replayCandidate}
              canToggleFreeBall={canToggleFreeBall}
              onFoul={() => scoringAction("foul", "Foul", String(foulPenalty), "danger")}
              onMiss={() => scoringAction("miss", "Snooker miss", String(missPenalty), "danger")}
              onSolve={() => scoringAction("solve", "Solve", "+1", "success")}
              onEndTurn={() => { tap(); endTurn(); setToast({ id: Date.now(), msg: `→ ${nextShooter()?.nickname ?? "next"}`, tone: "info" }); }}
              moreOpen={moreOpen}
              onMoreOpen={() => setMoreOpen(true)}
              onMoreClose={() => setMoreOpen(false)}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={() => { tap(); undo(); setToast({ id: Date.now(), msg: "↺ Undone", tone: "info" }); }}
              onRedo={() => { setMoreOpen(false); tap(); redo(); setToast({ id: Date.now(), msg: "↻ Redone", tone: "info" }); }}
              onEndFrame={() => { setMoreOpen(false); handleEndFrame(); }}
              onReRack={() => {
                rerack();
                setToast({ id: Date.now(), msg: "🔄 ขอเริ่มเฟรมใหม่ (Re-rack 0-0)", tone: "info" });
              }}
              onConcede={() => concede()}
              onOpenFoulOptions={() => setFoulOptionsOpen(true)}
              onPlayAgain={() => {
                if (!replayCandidate) return;
                playAgain();
                setToast({ id: Date.now(), msg: `🔁 ให้ ${replayCandidate.nickname} แทงซ้ำ (Play Again)`, tone: "info" });
              }}
              onToggleFreeBall={() => {
                const nextVal = !freeBallActive;
                if (nextVal && !canToggleFreeBall) return;
                setFreeBall(nextVal);
                if (nextVal) {
                  setToast({ id: Date.now(), msg: "⭐ เปิดใช้งานฟรีบอล (Free Ball Active)", tone: "success" });
                }
              }}
              freeBallActive={freeBallActive}
            />
          </div>
        </div>
      </div>

      <Sheet open={!!escape && mode === "balls" && !replayActive} onClose={() => setEscape(null)} title={th ? "บันทึกช็อตแก้สนุ้ก" : "Record snooker escape"} side="dialog">
        {escape && <div className="grid gap-3">
          <label className="grid gap-1 text-sm font-medium">
            {th ? "คนที่วางสนุ้ก" : "Who laid the snooker?"}
            <select value={escape.setterId} onChange={event => setEscape({ ...escape, setterId: event.target.value })} className="min-h-11 rounded-lg border border-input bg-card px-3">
              <option value="">{th ? "เลือกผู้เล่น" : "Choose a player"}</option>
              {players.filter(player => player.id !== shooter.id).map(player => <option key={player.id} value={player.id}>{player.nickname}</option>)}
            </select>
          </label>
          {escape.kind === "miss" ? <>
            <button type="button" disabled={!escape.setterId} className="min-h-11 rounded-lg border border-border px-3 text-left disabled:opacity-50" onClick={() => recordEscape("miss")}>
              {th ? "ไม่โดนลูกและไม่มีฟาวล์อื่น" : "Clean miss"} · {missPenalty}
            </button>
            <button type="button" disabled={!escape.setterId} className="min-h-11 rounded-lg border border-destructive/40 px-3 text-left disabled:opacity-50" onClick={() => recordEscape("foul")}>
              {th ? "แก้สนุ้กแล้วฟาวล์" : "Escape foul"} · {foulPenalty}
            </button>
          </> : <>
            <button type="button" disabled={!escape.setterId} className="min-h-11 rounded-lg border border-border px-3 text-left disabled:opacity-50" onClick={() => recordEscape("solve")}>
              {th ? "แก้ได้ ลูกไม่ลง" : "Legal escape without a pot"} · +1
            </button>
            <p className="text-sm text-muted-foreground">{th ? "ถ้าลูกลง เลือกลูกเพื่อบันทึกคะแนนและโบนัส +1 ในช็อตเดียว" : "If a ball dropped, choose it to record the pot and the +1 escape bonus in one shot."}</p>
            <div className="grid grid-cols-2 gap-2">
              {legal.map(ball => <button key={ball} type="button" disabled={!escape.setterId} className="min-h-11 rounded-lg border border-primary/40 px-3 text-left disabled:opacity-50" onClick={() => recordEscape("solve", ball)}>
                {th ? "ลง" : "Pot"} {BALL_NAME[ball]} · +{freeBallActive ? 1 : ballValues[ball]} +1
              </button>)}
            </div>
          </>}
        </div>}
      </Sheet>
      <Sheet open={blackSpecialOpen && blackSpecialAllowed} onClose={() => setBlackSpecialOpen(false)} title="กติกาพิเศษลูกดำ" side="dialog">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">เลือกตามข้อตกลงก่อนเล่น · คิดคะแนนเพียงรายการเดียว</p>
          {canPotBlackAndWhite && <div>
            <p className="mb-2 text-sm font-bold">ดำลงและขาวลงตาม</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BLACK_MULTIPLIERS.map(factor => <button type="button" key={factor} className="min-h-14 rounded-xl border border-primary/40 bg-primary/10 font-bold text-primary" onClick={() => { pot("black", factor); setBlackSpecialOpen(false); }}>
                ×{factor} / +{ballValues.black * factor}
              </button>)}
            </div>
          </div>}
          <div>
            <p className="mb-2 text-sm font-bold">ฟาวล์ลูกดำ</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BLACK_MULTIPLIERS.map(factor => <button type="button" key={factor} className="min-h-14 rounded-xl border border-destructive/40 bg-destructive/10 font-bold text-destructive" onClick={() => { foulWithOptions({ multiplier: factor }); setBlackSpecialOpen(false); }}>
                ×{factor} / {foulPenalty * factor}
              </button>)}
            </div>
          </div>
        </div>
      </Sheet>
      {/* Foul Options & Play Again Sheet */}
      <FoulOptionsSheet
        open={foulOptionsOpen}
        onClose={() => setFoulOptionsOpen(false)}
        mode={mode}
        housePenalty={Math.abs(foulPenalty)}
        internationalScoring={internationalScoring}
        awardsOpponent={awardsOpponent}
        minimumPenalty={Math.abs(foulPenalty)}
        onApplyFoul={(points, playAgainShot) => {
          tap("penalty");
          foulWithOptions({ points, playAgain: playAgainShot });
          const freshFrames = useGameStore.getState().frames;
          const freshFrame = freshFrames[freshFrames.length - 1];
          if (freshFrame?.endedAt) return;
          const latest = useGameStore.getState().events.filter(e => e.type !== "end_turn").at(-1);
          const penaltyText = latest?.scoreRecipientId
            ? `Foul +${latest.scoreDelta} → ${latest.targetName}`
            : `Foul -${points}`;
          setToast({
            id: Date.now(),
            msg: `${penaltyText}${playAgainShot ? " · ให้คนเดิมแทงซ้ำ" : ` · → ${nextShooter()?.nickname ?? "next"}`}`,
            tone: "danger",
          });
        }}
        onActivateFreeBall={() => {
          setFreeBall(true);
          setToast({ id: Date.now(), msg: "⭐ ประกาศฟรีบอล (Free Ball Active)", tone: "success" });
        }}
      />

      {/* Action consequence toast — flashes clearly on every scoring tap */}
      {toast ? (
        <ActionToast
          key={toast.id}
          message={toast.msg}
          tone={toast.tone}
          onDone={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
