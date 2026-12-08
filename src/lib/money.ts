import type { BallCounts, BallColor, GameMode, MoneyRateUnit, Player, GameEvent, ArchivedGame } from "@/types";
import { ballValue } from "./rules";

export interface MoneyResult {
  /** net money per playerId */
  net: Record<string, number>;
  /** directed flow per player: playerId owes targetId the amount contributed */
  flows: Array<{ fromId: string; toId: string; amount: number }>;
}

const BALL_START_TOTAL: Record<BallColor, number> = {
  red: 15,
  yellow: 1,
  green: 1,
  brown: 1,
  blue: 1,
  pink: 1,
  black: 1,
};

/** number of balls actually potted for this player (start count - current) */
export function ballsPotted(counts: BallCounts): number {
  let t = 0;
  for (const c of Object.keys(BALL_START_TOTAL) as BallColor[]) {
    t += BALL_START_TOTAL[c] - counts[c];
  }
  return t;
}

/**
 * Money engine.
 *
 * Core rule (Thai "eat the one you bet on"): each player scores points; the
 * money value of those points is paid BY the player's target. So:
 *   net[scorer] += value      (scorer earns from target)
 *   net[target] -= value      (target pays for scorer's results)
 * Negative points (fouls/snooker misses) simply flip the direction.
 * Because targets form a cycle, the table always sums to zero.
 *
 * - Money-per-point: value = points × rate
 * - Money-per-ball:  value = ballsPotted × rate
 */
export function computeFrameMoney(args: {
  mode: GameMode;
  players: Player[];
  scores: Record<string, number>;
  ballCounts?: Record<string, (BallCounts & { total?: number }) | { total: number }>;
  targetCycle: Record<string, string>;
  moneyPer: MoneyRateUnit;
  moneyRate: number;
  /** New events carry their actual counterparty. Legacy score-only callers still work. */
  events?: readonly Pick<GameEvent, "playerId" | "targetId" | "type" | "points" | "undone" | "scoreRecipientId" | "scoreDelta">[];
}): MoneyResult {
  const { players, scores, targetCycle, moneyRate, moneyPer, ballCounts, events = [] } = args;
  const net: Record<string, number> = Object.fromEntries(players.map((p) => [p.id, 0]));
  const flows: MoneyResult["flows"] = [];

  const ids = new Set(players.map(p => p.id));
  if (ids.size !== players.length || !Number.isFinite(moneyRate) || moneyRate < 0) {
    throw new Error("Invalid frame money inputs");
  }
  const accounted: Record<string, number> = {};
  const post = (id: string, targetId: string | undefined, units: number) => {
    if (!Number.isFinite(units)) throw new Error("Invalid score");
    if (units === 0) return;
    if (!targetId || !ids.has(id) || !ids.has(targetId) || id === targetId) {
      throw new Error("Invalid scoring counterparty");
    }
    const rawValue = units * moneyRate;
    const value = Math.sign(rawValue) * Math.round((Math.abs(rawValue) + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(value)) throw new Error("Invalid monetary amount");
    if (value === 0) return;
    net[id] += value;
    net[targetId] -= value;
    flows.push(value > 0
      ? { fromId: targetId, toId: id, amount: value / 100 }
      : { fromId: id, toId: targetId, amount: -value / 100 });
  };

  // Post explicit shot events exactly once. Counterparties are frozen on the
  // event, so a temporary replay visit cannot rewrite earlier obligations.
  for (const event of events) {
    if (event.undone || !["pot", "foul", "snooker_miss", "snooker_hit"].includes(event.type)) continue;
    if (!ids.has(event.playerId)) throw new Error("Unknown scorer");
    post(event.playerId, event.targetId ?? targetCycle[event.playerId], event.points);
    const scoreId = event.scoreRecipientId ?? event.playerId;
    if (!ids.has(scoreId)) throw new Error("Unknown score recipient");
    accounted[scoreId] = (accounted[scoreId] ?? 0) + (event.scoreDelta ?? event.points);
  }

  for (const p of players) {
    const id = p.id;
    let units = scores[id];
    // In both point count and ball count modes, scores[id] already accumulates the net game
    // value (+1 for red/yellow/green/blue/pink, +2 for brown/black, -2 foul, -1 miss, +1 solve).
    // If scores[id] is undefined, fall back to ballCounts if provided.
    if (units === undefined && moneyPer === "ball" && ballCounts) {
      const bc = ballCounts[id] as (BallCounts & { total?: number }) | undefined;
      if (typeof bc?.total === "number") {
        units = bc.total;
      } else if (bc) {
        units =
          (bc.red ?? 0) +
          (bc.yellow ?? 0) +
          (bc.green ?? 0) +
          (bc.brown ?? 0) * 2 +
          (bc.blue ?? 0) +
          (bc.pink ?? 0) +
          (bc.black ?? 0) * 2;
      }
    }
    // Residual accommodates legacy snapshots / manually restored score totals
    // without double-counting recorded events.
    post(id, targetCycle[id], (units ?? accounted[id] ?? 0) - (accounted[id] ?? 0));
  }

  // The accumulator is integer satang; public balances remain in baht.
  for (const k of Object.keys(net)) net[k] /= 100;
  return { net, flows };
}

/** Merge a frame's net into a running balance. */
export function mergeRunning(
  running: Record<string, number>,
  frameNet: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = { ...running };
  for (const [k, v] of Object.entries(frameNet)) out[k] = (out[k] ?? 0) + v;
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 100) / 100;
  return out;
}

export interface SettlementInstruction {
  fromPlayerId: string;
  fromName: string;
  toPlayerId: string;
  toName: string;
  amount: number;
}

/**
 * Minimal-transfer optimizer: settles all players to net zero producing at
 * most (n-1) transfers via greedy largest-debtor→largest-creditor matching.
 */
export function optimizeTransfers(
  net: Record<string, number>,
  players: Player[]
): SettlementInstruction[] {
  const names = Object.fromEntries(players.map((p) => [p.id, p.nickname]));
  const creditors = players
    .map((p) => ({ id: p.id, bal: net[p.id] ?? 0 }))
    .filter((x) => x.bal > 1e-9)
    .sort((a, b) => b.bal - a.bal);
  const debtors = players
    .map((p) => ({ id: p.id, bal: net[p.id] ?? 0 }))
    .filter((x) => x.bal < -1e-9)
    .sort((a, b) => a.bal - b.bal);

  const result: SettlementInstruction[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci];
    const d = debtors[di];
    const amt = Math.min(c.bal, -d.bal);
    if (amt > 1e-9) {
      result.push({
        fromPlayerId: d.id,
        fromName: names[d.id] ?? d.id,
        toPlayerId: c.id,
        toName: names[c.id] ?? c.id,
        amount: Math.round(amt * 100) / 100,
      });
      c.bal -= amt;
      d.bal += amt;
    }
    if (Math.abs(c.bal) < 1e-9) ci++;
    if (Math.abs(d.bal) < 1e-9) di++;
  }
  return result;
}

/** money value of a single potted ball event */
export function potMoney(
  ball: BallColor,
  mode: GameMode,
  _moneyPer: MoneyRateUnit,
  moneyRate: number
): number {
  return ballValue(ball, mode) * moneyRate;
}
/** Split fee in whole satang, crediting the person who actually paid it.
 * With no confirmed payer the internal game balances remain unchanged. */
export function tableFeeSettlement(raw: Record<string, number>, players: Player[], fee: number, payerId?: string) {
  if (!Number.isFinite(fee) || fee < 0 || !Number.isSafeInteger(Math.round(fee * 100))) {
    throw new Error("Invalid table fee");
  }
  const ids = [...new Set(players.map(p => p.id))].sort();
  const feeSatang = Math.round(fee * 100);
  const balances = Object.fromEntries(ids.map(id => [id, Math.round((raw[id] ?? 0) * 100)]));
  const shares: Record<string, number> = {};
  const payerConfirmed = !!payerId && ids.includes(payerId);
  if (ids.length) {
    const each = Math.floor(feeSatang / ids.length);
    const remainder = feeSatang % ids.length;
    ids.forEach((id, i) => {
      const share = each + Number(i < remainder);
      shares[id] = share / 100;
      if (payerConfirmed) balances[id] -= share;
    });
    if (payerConfirmed && payerId) balances[payerId] += feeSatang;
  }
  for (const id of ids) balances[id] /= 100;
  return { balances, shares, unresolved: feeSatang > 0 && !payerConfirmed };
}

/** Legacy fees lacking a payer must not be treated as balanced transfers. */
export function archivedSettlementBalances(game: ArchivedGame): Record<string, number> {
  if (game.tableFee > 0 && !game.players.some(p => p.id === game.tableFeePayerId)) {
    return game.rawBalances;
  }
  return game.balances;
}
