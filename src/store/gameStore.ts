"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  BALL_ORDER,
  BALL_START,
  ballValue,
  BreakPhase,
  buildTargetCycle,
  nextFrameOrder,
  DEFAULT_CUSTOM_RULES,
  getTableFoulValue,
  getMissValue,
  inferBreakPhase,
  legalBalls,
  internationalFoulAward,
  pottedBallsPerPlayer,
} from "@/lib/rules";
import {
  computeFrameMoney,
  mergeRunning,
  tableFeeSettlement,
  optimizeTransfers,
  archivedSettlementBalances,
  type MoneyResult,
} from "@/lib/money";
import type {
  ArchivedFrame,
  ArchivedGame,
  BallColor,
  BallCounts,
  CustomRulesConfig,
  FrameSnapshot,
  GameEvent,
  GameMode,
  MoneyRateUnit,
  Player,
  SessionSummary,
} from "@/types";

let uid = 0;
const nid = () => `${Date.now().toString(36)}_${(uid++).toString(36)}`;

/** True when ONLY the black ball remains on the table (no reds, no other colours) */
function isOnlyBlackLeft(counts: BallCounts): boolean {
  return (
    counts.black > 0 &&
    counts.red === 0 &&
    counts.yellow === 0 &&
    counts.green === 0 &&
    counts.brown === 0 &&
    counts.blue === 0 &&
    counts.pink === 0
  );
}

export interface PottedEvent extends GameEvent {
  ball: BallColor;
  isFreeBall?: boolean;
}

function initialCounts(redCount: number = 15): BallCounts {
  return { ...BALL_START, red: redCount, yellow: 1, green: 1, brown: 1, blue: 1, pink: 1, black: 1 };
}
function emptyScores(players: Player[]): Record<string, number> {
  return Object.fromEntries(players.map((p) => [p.id, 0]));
}
function buildCycle(players: Player[]): Record<string, string> {
  const idx = buildTargetCycle(players.length);
  const cycle: Record<string, string> = {};
  players.forEach((p, i) => (cycle[p.id] = players[idx[i]].id));
  return cycle;
}
function scoringTarget(frame: FrameSnapshot, scorerId: string): string {
  return frame.mode === "balls" && frame.replayVisit?.shooterId === scorerId
    ? frame.replayVisit.requesterId : frame.targetCycle[scorerId];
}
function officialOpponent(st: PersistShape, frame: FrameSnapshot, scorer: Player): Player {
  const requester = st.players.find(p => p.id === frame.replayVisit?.requesterId);
  return requester && requester.id !== scorer.id
    ? requester : st.players[(st.shooterIndex + 1) % st.players.length];
}
function officialPenalty(st: PersistShape, frame: FrameSnapshot, scorer: Player, selected?: number): number {
  const on = legalBalls(inferBreakPhase(st.events.filter(e => e.frameId === frame.id), scorer.id), st.ballCounts);
  return -internationalFoulAward(on.length === 1 ? on[0] : undefined, undefined, selected);
}
function makeFrame(players: Player[], mode: GameMode): FrameSnapshot {
  return {
    id: nid(),
    startedAt: Date.now(),
    mode,
    internationalScoring: mode === "points",
    scores: emptyScores(players),
    money: {},
    breaks: emptyScores(players),
    fouls: emptyScores(players),
    snookerMisses: emptyScores(players),
    snookerHits: emptyScores(players),
    targetCycle: buildCycle(players),
    eventIds: [],
    highestBreak: 0,
  };
}

interface PersistShape {
  session: SessionSummary | null;
  players: Player[];
  mode: GameMode;
  moneyRate: number;
  moneyPer: MoneyRateUnit;
  ballCounts: BallCounts;
  shooterIndex: number;
  reverse: boolean;
  sound: boolean;
  haptics: boolean;
  theme: string;
  locale: "th" | "en";
  frames: FrameSnapshot[];
  events: GameEvent[];
  startCounts: BallCounts;
  history: ArchivedGame[];
  customRules: CustomRulesConfig;
  paidTransfers: string[];
  freeBallActive: boolean;
  /** undo/redo stacks (in-memory only, not persisted) */
  undoStack: StateSnapshot[];
  redoStack: StateSnapshot[];
}

interface GameStore extends PersistShape {
  startSession: (o: { players: Player[]; mode: GameMode; moneyRate: number; moneyPer: MoneyRateUnit; redCount: number; tableFee?: number }) => void;
  endSession: () => SessionSummary | null;
  /** archive the finished game into history and reset to a blank slate (back to setup) */
  archiveAndReset: () => ArchivedGame | null;
  setMode: (m: GameMode) => void;
  setMoneyRate: (r: number) => void;
  setMoneyPer: (u: MoneyRateUnit) => void;
  pot: (ball: BallColor, multiplier?: number) => void;
  foul: () => void;
  snookerMiss: () => void;
  snookerHit: () => void;
  /** one composite scoring action (foul/miss/solve) that ALSO auto-advances the
   *  turn, so a single Undo reverts the whole "wrong press" to before it */
  applyScoring: (kind: "foul" | "miss" | "solve", setterId?: string) => void;
  endTurn: () => void;
  undo: () => void;
  redo: () => void;
  setShooterManual: (idx: number) => void;
  toggleReverse: () => void;
  skipPlayer: () => void;
  endFrame: () => void;
  /** End the frame AND record who should open next frame (auto-end on black ball). */
  endFrameWithOpener: (openerIndex: number) => void;
  /** Choose or change who opens the next frame */
  setNextFrameOpener: (openerIndex: number) => void;
  /** Re-open a paused frame if ended by mistake, restoring live state and rolling back net frame money */
  resumeFrame: () => void;
  newFrame: () => void;
  renamePlayer: (id: string, nickname: string) => void;
  toggleSound: () => void;
  toggleHaptics: () => void;
  setTheme: (theme: string) => void;
  setLocale: (locale: "th" | "en") => void;
  setActiveFrameId: () => void;
  /** settings popup (global) */
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  /** apply (or clear) the table fee to an archived game's balances; fee split evenly */
  setArchivedTableFee: (gameId: string, fee: number, payerId?: string) => void;
  /** custom rules configuration actions */
  setBallPointValue: (mode: GameMode, ball: BallColor, value: number) => void;
  setFoulPenalty: (mode: GameMode, value: number) => void;
  setMissPenalty: (mode: GameMode, value: number) => void;
  resetCustomRules: (mode?: GameMode) => void;
  clearHistory: () => void;
  markTransferPaid: (key: string) => void;
  undoTransferPayment: (key: string) => void;
  clearPaidTransfers: () => void;
  updatePlayerPromptPay: (playerId: string, promptpayId: string) => void;
  updateArchivedPromptPay: (gameId: string, playerId: string, promptpayId: string) => void;
  confirmArchivedPayment: (gameId: string, fromPlayerId: string, toPlayerId: string, amountSatang: number) => void;
  undoArchivedPayment: (gameId: string, fromPlayerId: string, toPlayerId: string, amountSatang: number | null) => void;
  /** Advanced tactical snooker rules & governance */
  setFreeBall: (active: boolean) => void;
  foulWithOptions: (opts?: { points?: number; playAgain?: boolean; multiplier?: number }) => void;
  playAgain: () => void;
  rerack: () => void;
  concede: (concedingPlayerId?: string) => void;
  respotBlack: () => void;
}

/** A full state snapshot used for undo/redo. Deep-copied because frames/events
 *  are mutated in place; the snapshot must capture the full story so Undo can
 *  truly return to the instant before a wrong press. */
export interface StateSnapshot {
  events: GameEvent[];
  frames: FrameSnapshot[];
  ballCounts: BallCounts;
  shooterIndex: number;
  session: SessionSummary | null;
  reverse: boolean;
  freeBallActive: boolean;
}

const MAX_HISTORY = 60;

function cloneSnapshot(st: PersistShape): StateSnapshot {
  return {
    events: JSON.parse(JSON.stringify(st.events)) as GameEvent[],
    frames: JSON.parse(JSON.stringify(st.frames)) as FrameSnapshot[],
    ballCounts: { ...st.ballCounts },
    shooterIndex: st.shooterIndex,
    session: st.session ? (JSON.parse(JSON.stringify(st.session)) as SessionSummary) : null,
    reverse: st.reverse,
    freeBallActive: st.freeBallActive ?? false,
  };
}

/** Record the current state on the undo stack (and clear redo, since the
 *  timeline forks). Call BEFORE mutating state. Mutates `st` in place so the
 *  caller includes the updated stacks in the following set(). */
function pushUndo(st: PersistShape) {
  st.undoStack.push(cloneSnapshot(st));
  if (st.undoStack.length > MAX_HISTORY) st.undoStack.shift();
  st.redoStack = [];
}

export function migrateGameState(persisted: unknown): PersistShape {
  const state = persisted as PersistShape;
  const legacy = state.paidTransfers ?? [];
  const history = [...(state.history ?? [])];
  if (!state.session && history[0] && legacy.length) {
    history[0] = {
      ...history[0],
      payments: [...(history[0].payments ?? []), ...legacy.flatMap((key) => {
        const [fromPlayerId, toPlayerId] = key.split("->");
        return fromPlayerId && toPlayerId
          ? [{ fromPlayerId, toPlayerId, amountSatang: null, confirmedAt: null }]
          : [];
      })],
    };
  }
  return { ...state, history };
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      session: null,
      players: [],
      mode: "points",
      moneyRate: 1,
      moneyPer: "point",
      ballCounts: initialCounts(),
      shooterIndex: 0,
      reverse: false,
      sound: true,
      haptics: true,
      theme: "mono",
      locale: "th",
      frames: [],
      events: [],
      startCounts: initialCounts(),
      history: [],
      customRules: DEFAULT_CUSTOM_RULES,
      undoStack: [],
      redoStack: [],
      settingsOpen: false,
      paidTransfers: [],
      freeBallActive: false,

      startSession: ({ players, mode, moneyRate, moneyPer, redCount = 15, tableFee = 0 }) => {
        if (players.length < 2) return;
        const id = nid();
        const frame = makeFrame(players, mode);
        const session: SessionSummary = {
          id,
          createdAt: Date.now(),
          mode,
          moneyRate,
          moneyPer,
          tableFee,
          redCount,
          players,
          frameIds: [frame.id],
          runningBalance: emptyScores(players),
          activeFrameId: frame.id,
          status: "live",
        };
        const counts = initialCounts(redCount);
        set({
          session,
          players,
          mode,
          moneyRate,
          moneyPer,
          undoStack: [],
          redoStack: [],
          settingsOpen: false,
          ballCounts: counts,
          startCounts: counts,
          shooterIndex: 0,
          reverse: false,
          frames: [frame],
          events: [],
          paidTransfers: [],
          freeBallActive: false,
        });
      },

      endSession: () => {
        const { session, frames } = get();
        if (!session) return null;
        const f = frames[frames.length - 1];
        if (f && !f.endedAt) f.endedAt = Date.now();
        set({ frames: [...frames], session: { ...session, status: "ended" } });
        return { ...session, status: "ended" };
      },

      archiveAndReset: () => {
        const st = get();
        if (!st.session) return null;
        // finalize active frame (settle money into running balance as endFrame does)
        const f = st.frames[st.frames.length - 1];
        let currentNet: Record<string, number> | null = null;
        if (f && !f.endedAt) {
          // An un-ended frame (e.g. mid-play) gets ended now. Its money is then
          // merged below. Frames already ended via endFrame() had their money
          // merged into runningBalance at that time, so we must NOT add again.
          const frameEvents = st.events.filter((e) => e.frameId === f.id && !e.undone);
          const money: MoneyResult = computeFrameMoney({
            events: frameEvents,
            mode: f.mode,
            players: st.players,
            scores: f.scores,
            ballCounts: Object.fromEntries(
              st.players.map((p) => [p.id, pottedBallsPerPlayer(frameEvents, p.id)])
            ),
            targetCycle: f.targetCycle,
            moneyPer: st.moneyPer,
            moneyRate: st.moneyRate,
          });
          f.money = money.net;
          f.endedAt = Date.now();
          currentNet = money.net;
        }
        // merge the last frame's net into the running balance
        const running = currentNet
          ? mergeRunning(st.session.runningBalance, currentNet)
          : st.session.runningBalance;
        const totalPoints = st.frames.reduce(
          (s, fr) =>
            s +
            Object.values(fr.scores).reduce((x, y) => x + (y > 0 ? y : 0), 0),
          0
        );
        // rawBalances = winnings before any table fee. The fee itself is decided
        // AFTER the game ends (at the summary), so archive with fee 0 here and let
        // setArchivedTableFee recompute the net from rawBalances later.
        // Per-frame snapshot so History can drill into each frame separately.
        const frameDetails: ArchivedFrame[] = st.frames.map((fr, i) => {
          const frameEvents = st.events.filter(
            (e) => e.frameId === fr.id && !e.undone
          );
          const potted: Record<string, BallCounts> = {};
          const totalPotted: BallCounts = {
            red: 0, yellow: 0, green: 0, brown: 0, blue: 0, pink: 0, black: 0,
          };
          for (const p of st.players) {
            const pc = pottedBallsPerPlayer(frameEvents, p.id);
            potted[p.id] = pc;
            for (const c of BALL_ORDER) totalPotted[c] += pc[c];
          }
          return {
            index: i,
            startedAt: fr.startedAt,
            endedAt: fr.endedAt,
            mode: fr.mode,
            scores: { ...fr.scores },
            money: { ...(fr.money ?? {}) },
            winnerId: fr.winnerId,
            highestBreak: fr.highestBreak,
            breaks: { ...fr.breaks },
            fouls: { ...fr.fouls },
            snookerMisses: { ...fr.snookerMisses },
            snookerHits: { ...fr.snookerHits },
            potted,
            totalPotted,
          };
        });
        const archived: ArchivedGame = {
          id: nid(),
          endedAt: Date.now(),
          mode: st.session.mode,
          moneyRate: st.session.moneyRate,
          moneyPer: st.session.moneyPer,
          redCount: st.session.redCount,
          tableFee: st.session.tableFee,
          players: st.players.map((p) => ({ ...p })),
          rawBalances: { ...running },
          balances: { ...running },
          frames: st.frames.length,
          totalPoints,
          frameDetails,
          payments: (st.paidTransfers ?? []).flatMap((key) => {
            const [fromPlayerId, toPlayerId] = key.split("->");
            return fromPlayerId && toPlayerId
              ? [{ fromPlayerId, toPlayerId, amountSatang: null, confirmedAt: null }]
              : [];
          }),
        };
        set({
          history: [archived, ...st.history],
          session: null,
          players: [],
          frames: [],
          events: [],
          ballCounts: initialCounts(),
          startCounts: initialCounts(),
          shooterIndex: 0,
          undoStack: [],
          redoStack: [],
          settingsOpen: false,
          paidTransfers: [],
          freeBallActive: false,
        });
        return archived;
      },
      setMode: (mode) => set({ mode }),
      setMoneyRate: (moneyRate) => set({ moneyRate }),
      setMoneyPer: (moneyPer) => set({ moneyPer }),

      pot: (ball, multiplier = 1) => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return;
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        const special = multiplier !== 1;
        if (special && (f.mode !== "balls" || ball !== "black" || st.freeBallActive ||
            ![2, 3, 4].includes(multiplier) || !legalBalls(inferBreakPhase(st.events.filter(e => e.frameId === f.id), scorer.id), st.ballCounts).includes("black"))) return;
        const counts = { ...st.ballCounts };
        // TURN BOUNDARY BEHAVIOUR — a pot is the start of a fresh undoable step.
        pushUndo(st);
        f.replayOffer = undefined;

        const isFreeBall = st.freeBallActive;
        let value: number;

        if (isFreeBall) {
          // Free ball nominated color counts as a red (+1 point / +1 ball) WITHOUT decrementing reds or colours!
          value = 1;
        } else {
          value = ballValue(ball, f.mode, f.internationalScoring ? null : st.customRules);
          // Re-spotting rule (USER-CONFIRMED):
          // - A RED pot is always consumed (removed from the table).
          // - A COLOUR pot RE-SPOTS (put back up) while any red remains on the
          //   table AND while the shooter is still in their COLOUR phase — the
          //   colour stays pressable so it can be potted again. A colour is only
          //   actually removed once reds are gone AND the phase has cycled back
          //   to RED_FIRST (ordered clear: yellow → … → black).
          const frameEvents = st.events.filter((e) => e.frameId === f.id && !e.undone);
          const phase = inferBreakPhase(frameEvents, scorer.id);
          if (ball === "red") {
            if (counts.red > 0) counts.red -= 1;
          } else {
            const clearing = counts.red === 0 && phase === BreakPhase.RED_FIRST;
            if (clearing && counts[ball] > 0) counts[ball] -= 1;
          }
        }

        const basePoints = value;
        value *= multiplier;
        // Consecutive points in the active turn/break only (BUG-03 fix)
        let currentTurnPoints = 0;
        for (let i = st.events.length - 1; i >= 0; i--) {
          const e = st.events[i];
          if (e.undone) continue;
          if (e.frameId !== f.id) break; // Frame boundary: never cross into past frames
          if (e.playerId !== scorer.id || e.type === "end_turn" || e.type === "foul" || e.type === "snooker_miss") {
            break;
          }
          if (e.type === "pot") {
            currentTurnPoints += e.points;
          }
        }
        const activeBreak = currentTurnPoints + value;

        const evt: PottedEvent = {
          id: nid(),
          ts: Date.now(),
          playerId: scorer.id,
          playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "pot",
          ball,
          isFreeBall: isFreeBall ? true : undefined,
          points: value,
          ...(special ? { multiplier, basePoints } : {}),
          breakValue: activeBreak,
          frameId: f.id,
          turnIndex: st.shooterIndex,
        };

        f.scores[scorer.id] = (f.scores[scorer.id] ?? 0) + value;
        f.breaks[scorer.id] = Math.max(f.breaks[scorer.id] ?? 0, activeBreak);
        const topBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
        f.highestBreak = topBreak;
        if (activeBreak >= topBreak && topBreak > 0) {
          f.highestBreakPlayerId = scorer.id;
        }
        f.eventIds.push(evt.id);

        // AUTO-END: potting the black ball while it was the only ball left
        // ends the frame immediately — the shooter who pots it opens next frame.
        const wasOnlyBlack = isOnlyBlackLeft(st.ballCounts); // check BEFORE decrement
        const newCounts = counts;
        if (!isFreeBall && ball === "black" && wasOnlyBlack) {
          // Compute frame money inline (same as endFrame)
          const allFrameEvents = [...st.events, evt].filter((e) => e.frameId === f.id && !e.undone);
          const money = computeFrameMoney({
            events: allFrameEvents,
            mode: f.mode,
            players: st.players,
            scores: f.scores,
            ballCounts: Object.fromEntries(
              st.players.map((p) => [p.id, pottedBallsPerPlayer(allFrameEvents, p.id)])
            ),
            targetCycle: f.targetCycle,
            moneyPer: st.moneyPer,
            moneyRate: st.moneyRate,
          });
          f.money = money.net;
          f.endedAt = Date.now();
          const best = Math.max(...st.players.map((p) => f.scores[p.id] ?? 0));
          const winners = st.players.filter((p) => (f.scores[p.id] ?? 0) === best);
          f.winnerId = winners.length === 1 ? winners[0].id : undefined;
          f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
          const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
          f.highestBreakPlayerId = topBreakPlayer?.id;
          const running = mergeRunning(st.session.runningBalance, money.net);
          set({
            ballCounts: newCounts,
            frames: [...st.frames],
            events: [...st.events, evt],
            freeBallActive: false,
            undoStack: st.undoStack,
            redoStack: st.redoStack,
            session: { ...st.session, runningBalance: running, nextFrameFirstShooter: st.shooterIndex },
          });
          return;
        }

        // A special black+white outcome ends the visit, but not the frame unless
        // it was the final black. The colour is handled only once above.
        const passEvt: GameEvent | undefined = special ? {
          id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id), type: "end_turn", points: 0,
          frameId: f.id, turnIndex: st.shooterIndex,
        } : undefined;
        let shooterIndex = st.shooterIndex;
        if (passEvt) {
          f.eventIds.push(passEvt.id);
          const returnIndex = f.replayVisit ? st.players.findIndex(p => p.id === f.replayVisit?.requesterId) : -1;
          shooterIndex = returnIndex >= 0 ? returnIndex : (st.shooterIndex + 1) % st.players.length;
          f.replayVisit = undefined;
        }
        set({
          shooterIndex,
          ballCounts: counts,
          frames: [...st.frames],
          events: passEvt ? [...st.events, evt, passEvt] : [...st.events, evt],
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      foul: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return;
        if (f.replayVisit || f.internationalScoring) return get().applyScoring("foul");
        const value = getTableFoulValue(f.mode, st.ballCounts, st.customRules);
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        f.replayOffer = undefined;
        const evt: GameEvent = {
          id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "foul", points: value, frameId: f.id, turnIndex: st.shooterIndex,
        };
        f.scores[scorer.id] = (f.scores[scorer.id] ?? 0) + value;
        f.fouls[scorer.id] = (f.fouls[scorer.id] ?? 0) + 1;
        f.eventIds.push(evt.id);
        set({ frames: [...st.frames], events: [...st.events, evt] });
      },

      snookerMiss: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return;
        if (f.internationalScoring) return get().applyScoring("miss");
        if (f.mode === "balls" && f.replayVisit) return get().applyScoring("foul");
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        const value = getMissValue(f.mode, st.customRules);
        f.replayOffer = undefined;
        const evt: GameEvent = {
          id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "snooker_miss", points: value, frameId: f.id, turnIndex: st.shooterIndex,
        };
        f.scores[scorer.id] = (f.scores[scorer.id] ?? 0) + value;
        f.snookerMisses[scorer.id] = (f.snookerMisses[scorer.id] ?? 0) + 1;
        f.eventIds.push(evt.id);
        set({ frames: [...st.frames], events: [...st.events, evt] });
      },

      snookerHit: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt || (f.mode === "balls" && f.replayVisit)) return;
        if (f.internationalScoring || f.mode === "balls") return get().applyScoring("solve");
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        f.replayOffer = undefined;
        const evt: GameEvent = {
          id: nid(),
          ts: Date.now(),
          playerId: scorer.id,
          playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "snooker_hit",
          points: 1,
          frameId: f.id,
          turnIndex: st.shooterIndex,
        };
        f.scores[scorer.id] = (f.scores[scorer.id] ?? 0) + 1;
        f.snookerHits[scorer.id] = (f.snookerHits[scorer.id] ?? 0) + 1;
        f.eventIds.push(evt.id);
        set({ frames: [...st.frames], events: [...st.events, evt] });
      },

      // One composite tap: scoring event + auto end-turn + advance in a SINGLE
      // snapshot, so one Undo reverts the whole "wrong press" (foul AND the
      // turn that passed) back to the instant before.
      applyScoring: (kind, setterId) => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        const n = st.players.length;
        if (!f || !st.session || !n || f.endedAt) return;
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        if (f.mode === "balls" && f.replayVisit && kind === "solve") return;
        if (f.mode === "balls" && f.replayVisit && kind === "miss") kind = "foul";
        // The actual setter can differ from the regular target after manual or
        // exceptional turns. Do not silently assume the normal target.
        const previousVisit = [...st.events].reverse().find(e => e.frameId === f.id && !e.undone && e.type === "end_turn");
        const actualSetter = f.mode === "balls" && kind === "solve"
          ? st.players.find(p => p.id === (setterId ?? previousVisit?.playerId) && p.id !== scorer.id)
          : undefined;
        if (f.mode === "balls" && kind === "solve" && !actualSetter) return;
        pushUndo(st);
        f.replayOffer = undefined;

        let type: GameEvent["type"];
        let points: number;
        if (kind === "foul") {
          type = "foul";
          points = f.internationalScoring ? officialPenalty(st, f, scorer) : getTableFoulValue(f.mode, st.ballCounts, st.customRules);
          f.fouls[scorer.id] = (f.fouls[scorer.id] ?? 0) + 1;
        } else if (kind === "miss") {
          type = "snooker_miss";
          points = f.internationalScoring ? officialPenalty(st, f, scorer) : getMissValue(f.mode, st.customRules);
          if (f.internationalScoring) f.fouls[scorer.id] = (f.fouls[scorer.id] ?? 0) + 1;
          f.snookerMisses[scorer.id] = (f.snookerMisses[scorer.id] ?? 0) + 1;
        } else {
          type = "snooker_hit";
          points = f.internationalScoring ? 0 : 1;
          f.snookerHits[scorer.id] = (f.snookerHits[scorer.id] ?? 0) + 1;
        }
        const awardTo = f.internationalScoring && points < 0 ? officialOpponent(st, f, scorer) : undefined;
        const scoreId = awardTo?.id ?? scorer.id;
        const scoreDelta = awardTo ? -points : points;
        f.scores[scoreId] = (f.scores[scoreId] ?? 0) + scoreDelta;
        const targetId = awardTo?.id ?? actualSetter?.id ?? scoringTarget(f, scorer.id);

        const evt: GameEvent = {
          id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
          targetId,
          targetName: st.players.find(p => p.id === targetId)?.nickname,
          ...(awardTo ? { scoreRecipientId: awardTo.id, scoreDelta } : {}),
          type, points, frameId: f.id, turnIndex: st.shooterIndex,
        };
        f.eventIds.push(evt.id);

        // FOUL or MISS on black auto-end: if only black was left, violation ends the frame immediately.
        // The fouling player opens next frame (they were "on" the black).
        if ((kind === "foul" || kind === "miss") && isOnlyBlackLeft(st.ballCounts)) {
          const allFrameEvents = [...st.events, evt].filter((e) => e.frameId === f.id && !e.undone);
          const money = computeFrameMoney({
            events: allFrameEvents,
            mode: f.mode,
            players: st.players,
            scores: f.scores,
            ballCounts: Object.fromEntries(
              st.players.map((p) => [p.id, pottedBallsPerPlayer(allFrameEvents, p.id)])
            ),
            targetCycle: f.targetCycle,
            moneyPer: st.moneyPer,
            moneyRate: st.moneyRate,
          });
          f.money = money.net;
          f.endedAt = Date.now();
          const best = Math.max(...st.players.map((p) => f.scores[p.id] ?? 0));
          const winners = st.players.filter((p) => (f.scores[p.id] ?? 0) === best);
          f.winnerId = winners.length === 1 ? winners[0].id : undefined;
          f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
          const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
          f.highestBreakPlayerId = topBreakPlayer?.id;
          const running = mergeRunning(st.session.runningBalance, money.net);
          set({
            frames: [...st.frames],
            events: [...st.events, evt],
            freeBallActive: false,
            undoStack: st.undoStack,
            redoStack: st.redoStack,
            session: { ...st.session, runningBalance: running, nextFrameFirstShooter: st.shooterIndex },
          });
          return;
        }

        const passEvt: GameEvent = {
          id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "end_turn", points: 0, frameId: f.id, turnIndex: st.shooterIndex,
        };
        f.eventIds.push(passEvt.id);

        const returnIndex = f.replayVisit ? st.players.findIndex(p => p.id === f.replayVisit?.requesterId) : -1;
        const nextShooter = returnIndex >= 0 ? returnIndex : (st.shooterIndex + 1) % n;
        f.replayVisit = undefined;
        if (kind === "foul" || kind === "miss") {
          f.replayOffer = { violationEventId: evt.id, shooterId: scorer.id, requesterId: st.players[nextShooter].id };
        }
        set({
          frames: [...st.frames],
          events: [...st.events, evt, passEvt],
          shooterIndex: nextShooter,
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      endTurn: () => {
        const st = get();
        const n = st.players.length;
        const f = st.frames[st.frames.length - 1];
        if (!n || !f || f.endedAt) return;
        pushUndo(st);
        const scorer = st.players[st.shooterIndex];
        // Record an end_turn event so the break engine knows this visit is over.
        // The next shooter starts a fresh visit, which means "pot red first"
        // (if any reds remain) rather than carrying on a stale colour shot.
        // NOTE: the event MUST be appended to the events array (not just
        // eventIds) or inferBreakPhase can never see the visit boundary and a
        // returning shooter would wrongly keep a colour continuation.
        let nextEvents = st.events;
        if (scorer) {
          const evt: GameEvent = {
            id: nid(), ts: Date.now(), playerId: scorer.id, playerName: scorer.nickname,
            targetId: scoringTarget(f, scorer.id),
            targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
            type: "end_turn", points: 0, frameId: f.id, turnIndex: st.shooterIndex,
          };
          f.eventIds.push(evt.id);
          nextEvents = [...st.events, evt];
        }
        const returnIndex = f.replayVisit ? st.players.findIndex(p => p.id === f.replayVisit?.requesterId) : -1;
        const idx = returnIndex >= 0 ? returnIndex : (st.shooterIndex + 1) % n;
        f.replayVisit = undefined;
        f.replayOffer = undefined;
        set({
          frames: [...st.frames],
          events: nextEvents,
          shooterIndex: idx,
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      setShooterManual: (idx) => {
        const st = get();
        if (idx < 0 || idx >= st.players.length) return;
        pushUndo(st);
        const f = st.frames[st.frames.length - 1];
        if (f) { f.replayVisit = undefined; f.replayOffer = undefined; }
        set({ frames: [...st.frames], shooterIndex: idx, undoStack: st.undoStack, redoStack: st.redoStack });
      },
      toggleReverse: () => {
        const st = get();
        pushUndo(st);
        set({ reverse: !st.reverse, undoStack: st.undoStack, redoStack: st.redoStack });
      },
      skipPlayer: () => get().endTurn(),

      undo: () => {
        const st = get();
        if (!st.session || !st.undoStack.length) return;
        const prev = st.undoStack[st.undoStack.length - 1];
        const cur = cloneSnapshot(st);
        st.redoStack.push(cur);
        if (st.redoStack.length > MAX_HISTORY) st.redoStack.shift();
        st.undoStack.pop();
        set({
          ...prev,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      redo: () => {
        const st = get();
        if (!st.session || !st.redoStack.length) return;
        const next = st.redoStack[st.redoStack.length - 1];
        const cur = cloneSnapshot(st);
        st.undoStack.push(cur);
        if (st.undoStack.length > MAX_HISTORY) st.undoStack.shift();
        st.redoStack.pop();
        set({
          ...next,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      endFrame: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session) return;
        if (f.endedAt) return;
        pushUndo(st);
        f.endedAt = Date.now();

        // Per-frame money: count balls potted in THIS frame only.
        const frameEvents = st.events.filter((e) => e.frameId === f.id && !e.undone);
        const money: MoneyResult = computeFrameMoney({
          events: frameEvents,
          mode: f.mode,
          players: st.players,
          scores: f.scores,
          // per-ball money: pass each player's OWN potted-ball counts from events
          ballCounts: Object.fromEntries(
            st.players.map((p) => [p.id, pottedBallsPerPlayer(frameEvents, p.id)])
          ),
          targetCycle: f.targetCycle,
          moneyPer: st.moneyPer,
          moneyRate: st.moneyRate,
        });
        f.money = money.net;

        let best = -Infinity;
        for (const p of st.players) {
          const sc = f.scores[p.id] ?? 0;
          if (sc > best) best = sc;
        }
        // winner = player(s) tied at best (even if negative)
        const winners = st.players.filter((p) => (f.scores[p.id] ?? 0) === best);
        f.winnerId = winners.length === 1 ? winners[0].id : undefined;
        f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
        const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
        f.highestBreakPlayerId = topBreakPlayer?.id;

        const running = mergeRunning(st.session.runningBalance, money.net);
        const nextOpener = (st.shooterIndex + 1) % Math.max(1, st.players.length);
        set({
          session: { ...st.session, runningBalance: running, nextFrameFirstShooter: nextOpener },
          frames: [...st.frames],
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      endFrameWithOpener: (openerIdx) => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return; // guard double-end
        pushUndo(st);
        const frameEvents = st.events.filter((e) => e.frameId === f.id && !e.undone);
        const money = computeFrameMoney({
          events: frameEvents,
          mode: f.mode,
          players: st.players,
          scores: f.scores,
          ballCounts: Object.fromEntries(
            st.players.map((p) => [p.id, pottedBallsPerPlayer(frameEvents, p.id)])
          ),
          targetCycle: f.targetCycle,
          moneyPer: st.moneyPer,
          moneyRate: st.moneyRate,
        });
        f.money = money.net;
        f.endedAt = Date.now();
        const best = Math.max(...st.players.map((p) => f.scores[p.id] ?? 0));
        const winners = st.players.filter((p) => (f.scores[p.id] ?? 0) === best);
        f.winnerId = winners.length === 1 ? winners[0].id : undefined;
        f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
        const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
        f.highestBreakPlayerId = topBreakPlayer?.id;
        const running = mergeRunning(st.session.runningBalance, money.net);
        set({
          session: { ...st.session, runningBalance: running, nextFrameFirstShooter: openerIdx },
          frames: [...st.frames],
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      setNextFrameOpener: (openerIdx: number) => {
        const st = get();
        if (!st.session) return;
        set({
          session: { ...st.session, nextFrameFirstShooter: openerIdx },
        });
      },

      resumeFrame: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || !f.endedAt) return;
        const prevRunning = { ...st.session.runningBalance };
        if (f.money) {
          for (const [pid, amt] of Object.entries(f.money)) {
            prevRunning[pid] = (prevRunning[pid] ?? 0) - amt;
          }
        }
        f.endedAt = undefined;
        f.winnerId = undefined;
        f.money = {};
        set({
          session: { ...st.session, runningBalance: prevRunning },
          frames: [...st.frames],
        });
      },

      newFrame: () => {
        const st = get();
        if (!st.session || !st.frames[st.frames.length - 1]?.endedAt) return;
        // Fix the designated opener and randomly draw a cycle without repeated directed pairings.
        const openerIdx = st.session.nextFrameFirstShooter ?? 0;
        const rotated = nextFrameOrder(st.players, openerIdx, st.frames.map((f) => f.targetCycle));
        const frame = makeFrame(rotated, st.mode);
        const session = {
          ...st.session,
          frameIds: [...st.session.frameIds, frame.id],
          activeFrameId: frame.id,
          nextFrameFirstShooter: undefined, // consumed
        };
        set({
          session,
          players: rotated,
          frames: [...st.frames, frame],
          ballCounts: initialCounts(st.session.redCount),
          startCounts: initialCounts(st.session.redCount),
          shooterIndex: 0,
          freeBallActive: false,
          undoStack: [],
          redoStack: [],
        });
      },

      renamePlayer: (id, nickname) =>
        set((s) => ({ players: s.players.map((p) => (p.id === id ? { ...p, nickname } : p)) })),
      toggleSound: () => set((s) => ({ sound: !s.sound })),
      toggleHaptics: () => set((s) => ({ haptics: !s.haptics })),
      setTheme: (theme) => set({ theme }),
      setLocale: (locale) => set({ locale }),
      setActiveFrameId: () => {
        const st = get();
        if (st.session && st.frames.length) {
          set({ session: { ...st.session, activeFrameId: st.frames[st.frames.length - 1].id } });
        }
      },
      openSettings: () => set({ settingsOpen: true }),
      closeSettings: () => set({ settingsOpen: false }),
      setArchivedTableFee: (gameId, fee, payerId) => {
        if (!Number.isFinite(fee) || fee < 0 || !Number.isSafeInteger(Math.round(fee * 100))) return;
        const feeVal = Math.round(fee * 100) / 100;
        const history = get().history.map((g) => {
          if (g.id !== gameId || g.payments?.some(payment => !payment.reversedAt)) return g;
          const selected = payerId ?? g.tableFeePayerId;
          const payer = feeVal > 0 && g.players.some(p => p.id === selected) ? selected : undefined;
          const { balances } = tableFeeSettlement(g.rawBalances, g.players, feeVal, payer);
          return { ...g, tableFee: feeVal, tableFeePayerId: payer, balances };
        });
        set({ history });
      },
      setBallPointValue: (mode, ball, value) => {
        const { customRules } = get();
        const base = customRules || DEFAULT_CUSTOM_RULES;
        set({
          customRules: {
            ...base,
            [mode]: {
              ...base[mode],
              balls: {
                ...base[mode].balls,
                [ball]: value,
              },
            },
          },
        });
      },
      setFoulPenalty: (mode, value) => {
        const { customRules } = get();
        const base = customRules || DEFAULT_CUSTOM_RULES;
        set({
          customRules: {
            ...base,
            [mode]: {
              ...base[mode],
              foul: value,
            },
          },
        });
      },
      setMissPenalty: (mode, value) => {
        const { customRules } = get();
        const base = customRules || DEFAULT_CUSTOM_RULES;
        set({
          customRules: {
            ...base,
            [mode]: {
              ...base[mode],
              miss: value,
            },
          },
        });
      },
      resetCustomRules: (mode) => {
        const { customRules } = get();
        const base = customRules || DEFAULT_CUSTOM_RULES;
        if (mode) {
          set({
            customRules: {
              ...base,
              [mode]: {
                balls: { ...DEFAULT_CUSTOM_RULES[mode].balls },
                foul: DEFAULT_CUSTOM_RULES[mode].foul,
                miss: DEFAULT_CUSTOM_RULES[mode].miss,
              },
            },
          });
        } else {
          set({ customRules: DEFAULT_CUSTOM_RULES });
        }
      },
      clearHistory: () => set({ history: [] }),
      markTransferPaid: (key: string) =>
        set((s) => ({
          paidTransfers: (s.paidTransfers ?? []).includes(key)
            ? (s.paidTransfers ?? [])
            : [...(s.paidTransfers ?? []), key],
        })),
      undoTransferPayment: (key: string) =>
        set((s) => ({
          paidTransfers: (s.paidTransfers ?? []).filter((k) => k !== key),
        })),
      clearPaidTransfers: () => set({ paidTransfers: [] }),
      updatePlayerPromptPay: (playerId: string, promptpayId: string) =>
        set((s) => ({
          players: (s.players ?? []).map((p) =>
            p.id === playerId ? { ...p, promptpayId: promptpayId.trim() } : p
          ),
        })),
      updateArchivedPromptPay: (gameId, playerId, promptpayId) =>
        set((s) => ({
          history: s.history.map((game) => game.id !== gameId ? game : {
            ...game,
            players: game.players.map((player) => player.id === playerId
              ? { ...player, promptpayId: promptpayId.trim() } : player),
          }),
        })),
      confirmArchivedPayment: (gameId, fromPlayerId, toPlayerId, amountSatang) => {
        if (!Number.isSafeInteger(amountSatang) || amountSatang <= 0 || fromPlayerId === toPlayerId) return;
        set((s) => ({
          history: s.history.map((game) => {
            if (game.id !== gameId) return game;
            if (tableFeeSettlement(game.rawBalances, game.players, game.tableFee ?? 0, game.tableFeePayerId).unresolved) return game;
            const transfers = optimizeTransfers(archivedSettlementBalances(game), game.players);
            const matches = (payment: { fromPlayerId: string; toPlayerId: string; amountSatang: number | null }) =>
              transfers.some(t => t.fromPlayerId === payment.fromPlayerId && t.toPlayerId === payment.toPlayerId &&
                Math.round(t.amount * 100) === payment.amountSatang);
            const active = (game.payments ?? []).filter(payment => !payment.reversedAt);
            // Never replace a confirmed payment implicitly. Unmatched legacy or
            // changed obligations require an explicit record correction.
            if (!matches({ fromPlayerId, toPlayerId, amountSatang }) ||
                active.some(payment => !matches(payment) ||
                  (payment.fromPlayerId === fromPlayerId && payment.toPlayerId === toPlayerId))) return game;
            return {
              ...game,
              payments: [...(game.payments ?? []), { fromPlayerId, toPlayerId, amountSatang, confirmedAt: Date.now() }],
            };
          }),
        }));
      },
      undoArchivedPayment: (gameId, fromPlayerId, toPlayerId, amountSatang) =>
        set((s) => ({
          history: s.history.map((game) => game.id !== gameId ? game : {
            ...game,
            payments: (game.payments ?? []).map((payment) =>
              payment.fromPlayerId === fromPlayerId && payment.toPlayerId === toPlayerId &&
              payment.amountSatang === amountSatang && !payment.reversedAt
                ? { ...payment, reversedAt: Date.now() } : payment),
          }),
        })),

      setFreeBall: (active: boolean) => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || f.endedAt || (active && f.mode === "balls" && f.replayVisit)) return;
        if (active) f.replayOffer = undefined;
        set({ freeBallActive: active, frames: [...st.frames] });
      },

      foulWithOptions: (opts) => {
        const { points, playAgain = false, multiplier = 1 } = opts ?? {};
        const st = get();
        const f = st.frames[st.frames.length - 1];
        const n = st.players.length;
        if (!f || !st.session || !n || f.endedAt) return;
        const scorer = st.players[st.shooterIndex];
        if (!scorer) return;
        if (multiplier !== 1 && (f.mode !== "balls" || ![2, 3, 4].includes(multiplier) ||
            !legalBalls(inferBreakPhase(st.events.filter(e => e.frameId === f.id), scorer.id), st.ballCounts).includes("black"))) return;
        pushUndo(st);

        const defaultPenalty = getTableFoulValue(f.mode, st.ballCounts, st.customRules);
        const basePoints = f.internationalScoring ? officialPenalty(st, f, scorer, points) : f.mode === "balls" ? defaultPenalty : points !== undefined ? -Math.abs(points) : defaultPenalty;
        const penalty = basePoints * multiplier;
        f.replayOffer = undefined;

        const awardTo = f.internationalScoring ? officialOpponent(st, f, scorer) : undefined;
        const scoreId = awardTo?.id ?? scorer.id;
        const scoreDelta = awardTo ? -penalty : penalty;
        f.scores[scoreId] = (f.scores[scoreId] ?? 0) + scoreDelta;
        f.fouls[scorer.id] = (f.fouls[scorer.id] ?? 0) + 1;
        const targetId = awardTo?.id ?? scoringTarget(f, scorer.id);

        const evt: GameEvent = {
          id: nid(),
          ts: Date.now(),
          playerId: scorer.id,
          playerName: scorer.nickname,
          targetId,
          targetName: st.players.find(p => p.id === targetId)?.nickname,
          ...(awardTo ? { scoreRecipientId: awardTo.id, scoreDelta } : {}),
          type: "foul",
          points: penalty,
          ...(multiplier !== 1 ? { multiplier, basePoints, ball: "black" as const } : {}),
          frameId: f.id,
          turnIndex: st.shooterIndex,
        };
        f.eventIds.push(evt.id);

        if (isOnlyBlackLeft(st.ballCounts)) {
          const allFrameEvents = [...st.events, evt].filter((e) => e.frameId === f.id && !e.undone);
          const money = computeFrameMoney({
            events: allFrameEvents,
            mode: f.mode,
            players: st.players,
            scores: f.scores,
            ballCounts: Object.fromEntries(
              st.players.map((p) => [p.id, pottedBallsPerPlayer(allFrameEvents, p.id)])
            ),
            targetCycle: f.targetCycle,
            moneyPer: st.moneyPer,
            moneyRate: st.moneyRate,
          });
          f.money = money.net;
          f.endedAt = Date.now();
          const best = Math.max(...st.players.map((p) => f.scores[p.id] ?? 0));
          const winners = st.players.filter((p) => (f.scores[p.id] ?? 0) === best);
          f.winnerId = winners.length === 1 ? winners[0].id : undefined;
          f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
          const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
          f.highestBreakPlayerId = topBreakPlayer?.id;
          const running = mergeRunning(st.session.runningBalance, money.net);
          set({
            frames: [...st.frames],
            events: [...st.events, evt],
            freeBallActive: false,
            undoStack: st.undoStack,
            redoStack: st.redoStack,
            session: { ...st.session, runningBalance: running, nextFrameFirstShooter: st.shooterIndex },
          });
          return;
        }

        const passEvt: GameEvent = {
          id: nid(),
          ts: Date.now(),
          playerId: scorer.id,
          playerName: scorer.nickname,
          targetId: scoringTarget(f, scorer.id),
          targetName: st.players.find((p) => p.id === scoringTarget(f, scorer.id))?.nickname,
          type: "end_turn",
          points: 0,
          frameId: f.id,
          turnIndex: st.shooterIndex,
        };
        f.eventIds.push(passEvt.id);

        const returnIndex = f.replayVisit ? st.players.findIndex(p => p.id === f.replayVisit?.requesterId) : -1;
        const requesterIndex = returnIndex >= 0 ? returnIndex : (st.shooterIndex + 1) % n;
        const offer = { violationEventId: evt.id, shooterId: scorer.id, requesterId: st.players[requesterIndex].id };
        f.replayOffer = playAgain ? undefined : offer;
        f.replayVisit = playAgain ? offer : undefined;
        const nextShooter = playAgain ? st.shooterIndex : requesterIndex;
        set({
          frames: [...st.frames],
          events: [...st.events, evt, passEvt],
          shooterIndex: nextShooter,
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      playAgain: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        const offer = f?.replayOffer;
        if (!st.session || !f || f.endedAt || !offer || f.replayVisit ||
            st.players[st.shooterIndex]?.id !== offer.requesterId) return;
        const targetIndex = st.players.findIndex(p => p.id === offer.shooterId);
        if (targetIndex < 0 || targetIndex === st.shooterIndex) return;
        pushUndo(st);
        f.replayVisit = offer;
        f.replayOffer = undefined;
        set({
          frames: [...st.frames],
          shooterIndex: targetIndex,
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      rerack: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return;
        pushUndo(st);

        f.scores = emptyScores(st.players);
        f.breaks = emptyScores(st.players);
        f.fouls = emptyScores(st.players);
        f.snookerMisses = emptyScores(st.players);
        f.snookerHits = emptyScores(st.players);
        f.highestBreak = 0;
        f.highestBreakPlayerId = undefined;
        f.winnerId = undefined;
        f.money = {};
        f.startedAt = Date.now();

        const events = st.events.map((e) => (e.frameId === f.id ? { ...e, undone: true } : e));
        f.eventIds = [];
        f.replayOffer = undefined;
        f.replayVisit = undefined;

        const counts = initialCounts(st.session.redCount);
        set({
          ballCounts: counts,
          startCounts: counts,
          shooterIndex: 0,
          freeBallActive: false,
          frames: [...st.frames],
          events,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      concede: (concedingPlayerId?: string) => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session || f.endedAt) return;
        pushUndo(st);

        let winnerId: string | undefined;
        if (concedingPlayerId) {
          const opponents = st.players.filter((p) => p.id !== concedingPlayerId);
          const maxScore = Math.max(...opponents.map((p) => f.scores[p.id] ?? 0));
          const topOpponents = opponents.filter((p) => (f.scores[p.id] ?? 0) === maxScore);
          winnerId = topOpponents.length === 1 ? topOpponents[0].id : undefined;
        } else {
          // If no specific conceder passed, award win to overall leader
          const maxScore = Math.max(...st.players.map((p) => f.scores[p.id] ?? 0));
          const leaders = st.players.filter((p) => (f.scores[p.id] ?? 0) === maxScore);
          winnerId = leaders.length === 1 ? leaders[0].id : undefined;
        }

        const frameEvents = st.events.filter((e) => e.frameId === f.id && !e.undone);
        const money = computeFrameMoney({
          events: frameEvents,
          mode: f.mode,
          players: st.players,
          scores: f.scores,
          ballCounts: Object.fromEntries(
            st.players.map((p) => [p.id, pottedBallsPerPlayer(frameEvents, p.id)])
          ),
          targetCycle: f.targetCycle,
          moneyPer: st.moneyPer,
          moneyRate: st.moneyRate,
        });
        f.money = money.net;
        f.endedAt = Date.now();
        f.winnerId = winnerId;
        f.highestBreak = Math.max(0, ...st.players.map((p) => f.breaks[p.id] ?? 0));
        const topBreakPlayer = st.players.find((p) => (f.breaks[p.id] ?? 0) === f.highestBreak && f.highestBreak > 0);
        f.highestBreakPlayerId = topBreakPlayer?.id;

        const running = mergeRunning(st.session.runningBalance, money.net);
        const nextOpener = (st.shooterIndex + 1) % Math.max(1, st.players.length);
        set({
          session: { ...st.session, runningBalance: running, nextFrameFirstShooter: nextOpener },
          frames: [...st.frames],
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },

      respotBlack: () => {
        const st = get();
        const f = st.frames[st.frames.length - 1];
        if (!f || !st.session) return;
        pushUndo(st);

        const prevRunning = { ...st.session.runningBalance };
        if (f.money) {
          for (const [pid, amt] of Object.entries(f.money)) {
            prevRunning[pid] = (prevRunning[pid] ?? 0) - amt;
          }
        }

        f.endedAt = undefined;
        f.winnerId = undefined;
        f.money = {};

        const respotCounts: BallCounts = {
          red: 0,
          yellow: 0,
          green: 0,
          brown: 0,
          blue: 0,
          pink: 0,
          black: 1,
        };

        set({
          session: { ...st.session, runningBalance: prevRunning },
          ballCounts: respotCounts,
          frames: [...st.frames],
          freeBallActive: false,
          undoStack: st.undoStack,
          redoStack: st.redoStack,
        });
      },
    }),
    {
      name: "smoke-master-v1",
      partialize: (s) => ({
        session: s.session,
        players: s.players,
        mode: s.mode,
        moneyRate: s.moneyRate,
        moneyPer: s.moneyPer,
        ballCounts: s.ballCounts,
        shooterIndex: s.shooterIndex,
        reverse: s.reverse,
        sound: s.sound,
        haptics: s.haptics,
        theme: s.theme,
        locale: s.locale,
        frames: s.frames,
        events: s.events,
        startCounts: s.startCounts,
        history: s.history,
        customRules: s.customRules,
        paidTransfers: s.paidTransfers ?? [],
        freeBallActive: s.freeBallActive ?? false,
      }),
      version: 2,
      migrate: migrateGameState,
    }
  )
);

/** selector: current active frame */
export function useActiveFrame() {
  return useGameStore((s) => s.frames[s.frames.length - 1] ?? null);
}
export function useIsLive() {
  return useGameStore((s) => !!s.session && s.session.status === "live");
}
const EMPTY_BAL = {} as Record<string, number>;
export function useRunningBalance() {
  return useGameStore((s) =>
    s.session?.runningBalance ? s.session.runningBalance : EMPTY_BAL
  );
}
/** selector: archived finished games (newest first) */
export function useHistory() {
  return useGameStore((s) => s.history);
}
