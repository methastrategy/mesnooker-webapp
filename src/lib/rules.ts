import type { BallColor, BallCounts, GameMode } from "@/types";

/** Official point values per ball for Point Count mode */
export const POINTS_RULES: Record<BallColor, number> = {
  red: 1,
  yellow: 2,
  green: 3,
  brown: 4,
  blue: 5,
  pink: 6,
  black: 7,
};

/** Point values per ball for Ball Count mode.
 *  User rule: red=1, every colour=1 EXCEPT brown(น้ำตาล) and black(ดำ)=2. */
export const BALLS_RULES: Record<BallColor, number> = {
  red: 1,
  yellow: 1,
  green: 1,
  brown: 2,
  blue: 1,
  pink: 1,
  black: 2,
};

export const BLACK_MULTIPLIERS: readonly number[] = [2, 3, 4, 5];

export function awardsOpponentFoulPoints(internationalScoring: boolean | undefined, playerCount: number): boolean {
  return !!internationalScoring && playerCount === 2;
}

export const FOUL_VALUES: Record<GameMode, number> = {
  // accumulate penalties as negative numbers
  points: -4,
  balls: -2,
};

/** Snooker "miss" (shoot the snook but it does not land / no foul): value is
 *  mode-dependent. Point count: −2. Ball count: −1. */
export const SNOOKER_MISS_VALUES: Record<GameMode, number> = {
  points: -2,
  balls: -1,
};

export const BALL_START: Record<BallColor, number> = {
  red: 15,
  yellow: 1,
  green: 1,
  brown: 1,
  blue: 1,
  pink: 1,
  black: 1,
};

export const BALL_ORDER: BallColor[] = [
  "red",
  "yellow",
  "green",
  "brown",
  "blue",
  "pink",
  "black",
];

/** Official potting order for the six colours once all reds are cleared. */
export const COLOUR_ORDER: BallColor[] = [
  "yellow",
  "green",
  "brown",
  "blue",
  "pink",
  "black",
];

export const BALL_NAME: Record<BallColor, string> = {
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  brown: "Brown",
  blue: "Blue",
  pink: "Pink",
  black: "Black",
};

export const BALL_HEX: Record<BallColor, string> = {
  red: "#da2c38",
  yellow: "#ffbe0b",
  green: "#238e55",
  brown: "#7e523b",
  blue: "#2b59c3",
  pink: "#f383a2",
  black: "#242728",
};

export const DEFAULT_CUSTOM_RULES: import("@/types").CustomRulesConfig = {
  points: {
    balls: { ...POINTS_RULES },
    foul: -4,
    miss: -2,
  },
  balls: {
    balls: { ...BALLS_RULES },
    foul: -2,
    miss: -1,
  },
};

/** point value of a ball in a given mode, with optional custom rule overrides */
export function ballValue(ball: BallColor, mode: GameMode, customRules?: import("@/types").CustomRulesConfig | null): number {
  if (customRules?.[mode]?.balls?.[ball] !== undefined) {
    return customRules[mode].balls[ball];
  }
  return mode === "points" ? POINTS_RULES[ball] : BALLS_RULES[ball];
}

/** Foul penalty (negative value) for the given mode */
export function getFoulValue(mode: GameMode, customRules?: import("@/types").CustomRulesConfig | null): number {
  if (customRules?.[mode]?.foul !== undefined) {
    return customRules[mode].foul;
  }
  return FOUL_VALUES[mode];
}

/** True only when one black and no other object balls remain. */
export function isOnlyBlackLeft(counts: BallCounts): boolean {
  return counts.black === 1 && BALL_ORDER.every((ball) => ball === "black" || counts[ball] === 0);
}

/** House foul rule: final sole black is a four-ball penalty, regardless of the normal custom foul value.
 * Points mode remains on its existing path until the international scoring migration. */
export function getTableFoulValue(
  mode: GameMode,
  counts: BallCounts,
  customRules?: import("@/types").CustomRulesConfig | null
): number {
  return mode === "balls" && isOnlyBlackLeft(counts) ? -4 : getFoulValue(mode, customRules);
}

/** Official foul award: max of nominated ball and highest applicable ball
 * involved, with minimum four; explicit seven-point offences may be selected.
 * The app records the referee/player decision, not the physical shot itself. */
export function internationalFoulAward(ballOn?: BallColor, involved?: BallColor, selected?: number): number {
  const chosen = Number.isFinite(selected) ? Math.round(Math.abs(selected!)) : 4;
  return Math.min(7, Math.max(4, ballOn ? POINTS_RULES[ballOn] : 0, involved ? POINTS_RULES[involved] : 0, chosen));
}

/** Snooker miss penalty (negative value) for the given mode */
export function getMissValue(mode: GameMode, customRules?: import("@/types").CustomRulesConfig | null): number {
  if (customRules?.[mode]?.miss !== undefined) {
    return customRules[mode].miss;
  }
  return SNOOKER_MISS_VALUES[mode];
}


/** Build the target cycle: player i scores against player (i-1) mod n.
 *  3 players: 0->2, 1->0, 2->1
 *  4 players: 0->3, 1->0, 2->1, 3->2
 *  Matching the spec: "1 scores against 3" (index0 target index n-1). */
export function buildTargetCycle(count: number): number[] {
  const cycle: number[] = [];
  for (let i = 0; i < count; i++) {
    cycle.push((i - 1 + count) % count);
  }
  return cycle;
}

/** Randomly choose a valid directed target cycle while retaining the opener.
 * Every player must have a different target from the immediately preceding
 * frame. Since each target appears exactly once, every payer also has a new
 * incoming scorer. With two players, a repeat is mathematically unavoidable.
 * Enumerate at most 7! candidate orders for the supported 2–8 player range. */
export function nextFrameOrder<T extends { id: string }>(
  players: T[],
  openerIndex: number,
  history: ReadonlyArray<Readonly<Record<string, string>>> = [],
  random: () => number = Math.random
): T[] {
  if (players.length < 2) return [...players];
  const opener = players[openerIndex] ?? players[0];
  const reversed = [...players].reverse();
  const at = reversed.indexOf(opener);
  const seed = [...reversed.slice(at), ...reversed.slice(0, at)];
  if (players.length === 2 || players.length > 8) return seed;
  const previous = history[history.length - 1] ??
    Object.fromEntries(players.map((p, i) => [p.id, players[(i - 1 + players.length) % players.length].id]));
  const valid: T[][] = [];
  function search(order: T[], remaining: T[]) {
    if (!remaining.length) {
      if (previous[opener.id] !== order[order.length - 1].id) valid.push(order);
      return;
    }
    const last = order[order.length - 1];
    for (const candidate of remaining) {
      if (previous[candidate.id] === last.id) continue;
      search([...order, candidate], remaining.filter((p) => p.id !== candidate.id));
    }
  }
  search([opener], seed.slice(1));
  return valid.length ? valid[Math.floor(random() * valid.length)] : seed;
}

/* ---------- Break / legal-move engine ---------- */

/** Thai snooker break rule: a turn alternates red → colour → red → colour.
 *  A foul or snooker-miss resets the break back to "must pot red first". */
export enum BreakPhase {
  RED_FIRST = "red_first",
  COLOUR = "colour",
}

/**
 * Determine the legal phase for the shooter based on the last shot in the
 * current break. Redefine from the events (reverse scan until a reset event).
 */
export function inferBreakPhase(
  events: Array<{ type: string; ball?: BallColor; playerId?: string; undone?: boolean; isFreeBall?: boolean }>,
  shooterId: string
): BreakPhase {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.undone) continue;
    // An end_turn means this visit/break is over: whoever shoots next starts a
    // fresh visit, so they must pot a red first (while reds remain). Do NOT
    // carry a stale "must play a colour" from a previous visit.
    if (e.type === "end_turn") {
      return BreakPhase.RED_FIRST;
    }
    // only consider this shooter's active break
    if (e.playerId && e.playerId !== shooterId) break;
    if (e.type === "foul" || e.type === "snooker_miss") {
      return BreakPhase.RED_FIRST;
    }
    if (e.type === "pot") {
      // A red pot (or free ball acting as a red) means "must now play a colour"; a colour pot means "red next".
      return (e.ball === "red" || e.isFreeBall) ? BreakPhase.COLOUR : BreakPhase.RED_FIRST;
    }
    if (e.type === "snooker_hit") {
      continue; // hit continues the break state
    }
  }
  return BreakPhase.RED_FIRST;
}

/** Which balls are legally pottable right now.
 *  RED_FIRST: only red while reds remain; once reds run out, the colours are
 *             potted to clear the table.
 *  COLOUR:    the six colours (red returns after a colour while reds remain).
 *
 *  Once all reds are gone, the colours MUST be potted in their official order
 *  (yellow → green → brown → blue → pink → black) — no skipping.
 *  Thai-snooker nuance: the shooter who pots the LAST red is still in their
 *  COLOUR phase, so they may pot ANY colour of their choice that one finishing
 *  time. Only once they have potted that free colour (phase cycles back to
 *  RED_FIRST) does strict ordered clearing begin. */
export function legalBalls(
  phase: BreakPhase,
  counts: BallCounts
): BallColor[] {
  const available = BALL_ORDER.filter((c) => counts[c] > 0);

  // Reds all gone → colours are cleared.
  if (counts.red === 0) {
    // Right after potting the last red, the shooter is still entitled to a
    // FREE colour of their choosing (completing their visit). Only after that
    // free colour do the remaining colours lock in order.
    if (phase === BreakPhase.COLOUR) {
      return available.filter((c) => c !== "red");
    }
    const next = COLOUR_ORDER.find((c) => counts[c] > 0);
    return next ? [next] : [];
  }

  if (phase === BreakPhase.RED_FIRST) {
    // reds still available → must pot red
    return available.filter((c) => c === "red");
  }
  // COLOUR phase: show colours only (no red until a colour has been potted)
  return available.filter((c) => c !== "red");
}

/** consecutive pot/hit count for the shooter's current break (resets on foul/miss) */
export function currentBreakCount(
  events: Array<{ type: string; playerId?: string; undone?: boolean; relatedPotId?: string }>,
  shooterId: string
): number {
  let count = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.undone) continue;
    if (e.playerId && e.playerId !== shooterId) break;
    if (e.type === "foul" || e.type === "snooker_miss" || e.type === "end_turn") break;
    if (e.type === "pot" || (e.type === "snooker_hit" && !e.relatedPotId)) count++;
  }
  return count;
}

/** Count how many balls of each colour this player potted in a frame (for per-ball money). */
export function pottedBallsPerPlayer(
  events: Array<{ type: string; playerId?: string; ball?: BallColor; undone?: boolean; isFreeBall?: boolean }>,
  playerId: string
): BallCounts {
  const c: BallCounts = { red: 0, yellow: 0, green: 0, brown: 0, blue: 0, pink: 0, black: 0 };
  events.forEach((e) => {
    if (e.undone) return;
    if (e.type === "pot" && e.playerId === playerId && e.ball) {
      if (e.isFreeBall) {
        c.red += 1;
      } else {
        c[e.ball] += 1;
      }
    }
  });
  return c;
}
