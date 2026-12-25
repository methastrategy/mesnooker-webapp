import type { ArchivedGame, FrameSnapshot, Player } from "@/types";
import { archivedSettlementBalances } from "@/lib/money";

export interface AggregatedPlayerRow {
  key: string;
  player: Player;
  games: number;
  net: number;
  pointsAsWinner: number;
  wins: number;
  highestNet: number;
  highestBreak: number;
}

export interface HistoryStatsSummary {
  rows: AggregatedPlayerRow[];
  sorted: AggregatedPlayerRow[];
  netData: Array<{ name: string; net: number }>;
  trendData: Array<{ game: number; [key: string]: number }>;
  topWins: number;
  bestSingleNet: number;
  totalPoints: number;
  totalPlayers: number;
}

/** Stable cross-session player key based on normalized nickname.
 *  Each new session generates a fresh player.id, so cross-session stats and
 *  filters aggregate players by normalized nickname rather than ephemeral UUIDs. */
export function playerIdentityKey(player: Pick<Player, "id" | "nickname">): string {
  const normalized = player.nickname?.trim().toLowerCase();
  return normalized || player.id;
}

/** Deduplicated roster across archived games (newest appearance metadata wins). */
export function uniqueHistoryPlayers(history: readonly ArchivedGame[]): Array<{ key: string; player: Player }> {
  const map = new Map<string, Player>();
  for (const g of history) {
    for (const p of g.players) {
      const key = playerIdentityKey(p);
      if (!map.has(key)) map.set(key, p);
    }
  }
  return [...map.entries()].map(([key, player]) => ({ key, player }));
}

export function gameHasPlayerKey(game: ArchivedGame, key: string): boolean {
  return game.players.some((p) => playerIdentityKey(p) === key);
}

/** Aggregate lifetime statistics across archived games by normalized player identity. */
export function aggregateHistoryStats(history: readonly ArchivedGame[]): HistoryStatsSummary {
  const meta = new Map<string, Player>();
  const played = new Map<string, number>();
  const net = new Map<string, number>();
  const pointsAsWinner = new Map<string, number>();
  const wins = new Map<string, number>();
  const highestNet = new Map<string, number>();
  const highestBreak = new Map<string, number>();

  let bestSingleNet = 0;
  let totalPoints = 0;

  for (const g of history) {
    const balances = archivedSettlementBalances(g);
    const idToKey = new Map<string, string>();
    for (const p of g.players) {
      const key = playerIdentityKey(p);
      idToKey.set(p.id, key);
      if (!meta.has(key)) meta.set(key, p);
    }

    const gameKeyBalance = new Map<string, number>();
    for (const p of g.players) {
      const key = idToKey.get(p.id)!;
      const bal = balances[p.id] ?? 0;
      gameKeyBalance.set(key, Math.round(((gameKeyBalance.get(key) ?? 0) + bal) * 100) / 100);
    }

    for (const [key, bal] of gameKeyBalance) {
      net.set(key, Math.round(((net.get(key) ?? 0) + bal) * 100) / 100);
      played.set(key, (played.get(key) ?? 0) + 1);
      highestNet.set(key, Math.max(highestNet.get(key) ?? 0, bal));
      bestSingleNet = Math.max(bestSingleNet, bal);
    }

    if (Array.isArray(g.frameDetails)) {
      for (const fr of g.frameDetails) {
        for (const p of g.players) {
          const key = idToKey.get(p.id)!;
          const brk = fr.breaks?.[p.id] ?? 0;
          highestBreak.set(key, Math.max(highestBreak.get(key) ?? 0, brk));
        }
      }
    }

    // Only credit a session win when at least one player finished with positive net balance.
    let top = 0;
    for (const bal of gameKeyBalance.values()) {
      if (bal > top) top = bal;
    }
    if (top > 0) {
      const winners = [...gameKeyBalance.entries()].filter(([, bal]) => bal === top).map(([k]) => k);
      for (const winnerKey of winners) {
        wins.set(winnerKey, (wins.get(winnerKey) ?? 0) + 1);
        pointsAsWinner.set(winnerKey, (pointsAsWinner.get(winnerKey) ?? 0) + g.totalPoints);
      }
      totalPoints += g.totalPoints;
    }
  }

  const rows: AggregatedPlayerRow[] = [...meta.entries()].map(([key, player]) => ({
    key,
    player,
    games: played.get(key) ?? 0,
    net: Math.round((net.get(key) ?? 0) * 100) / 100,
    pointsAsWinner: pointsAsWinner.get(key) ?? 0,
    wins: wins.get(key) ?? 0,
    highestNet: highestNet.get(key) ?? 0,
    highestBreak: highestBreak.get(key) ?? 0,
  }));

  const sorted = [...rows].sort((a, b) => b.net - a.net || b.wins - a.wins);
  const topWins = Math.max(0, ...rows.map((r) => r.wins));

  const netData = sorted
    .filter((r) => r.games > 0 && r.net !== 0)
    .map((r) => ({ name: r.player.nickname, net: r.net }));

  // Chronological cumulative net per normalized player identity
  const running = new Map<string, number>();
  const trendData: Array<{ game: number; [key: string]: number }> = [];
  [...history].reverse().forEach((g, i) => {
    const balances = archivedSettlementBalances(g);
    for (const p of g.players) {
      const key = playerIdentityKey(p);
      const bal = balances[p.id] ?? 0;
      running.set(key, Math.round(((running.get(key) ?? 0) + bal) * 100) / 100);
    }
    const point: { game: number; [key: string]: number } = { game: i + 1 };
    for (const [key, v] of running) point[key] = v;
    trendData.push(point);
  });

  return {
    rows,
    sorted,
    netData,
    trendData,
    topWins,
    bestSingleNet,
    totalPoints,
    totalPlayers: meta.size,
  };
}

export interface PlayerProfileSummary {
  framesPlayed: number;
  framesWon: number;
  sessions: number;
  money: number;
  earned: number;
  lost: number;
  bestBreak: number;
  recentFrames: Array<{
    id: string;
    startedAt: number;
    mode: "points" | "balls";
    score: number;
    money?: number;
    won: boolean;
  }>;
}

/** Combine live frames and archived history for a player's profile view. */
export function computePlayerProfile(
  player: Player,
  liveFrames: readonly FrameSnapshot[],
  history: readonly ArchivedGame[],
  hasLiveSession: boolean
): PlayerProfileSummary {
  const key = playerIdentityKey(player);
  let framesPlayed = 0;
  let framesWon = 0;
  let sessions = 0;
  let money = 0;
  let earned = 0;
  let lost = 0;
  let bestBreak = player.lifetime?.highestBreakLifetime ?? 0;
  const recentFrames: PlayerProfileSummary["recentFrames"] = [];

  for (const g of history) {
    const match = g.players.find((p) => playerIdentityKey(p) === key);
    if (!match) continue;
    sessions += 1;
    const balances = archivedSettlementBalances(g);
    const gNet = balances[match.id] ?? 0;

    if (Array.isArray(g.frameDetails) && g.frameDetails.length > 0) {
      for (const fr of g.frameDetails) {
        if (!(match.id in fr.scores)) continue;
        framesPlayed += 1;
        const won = fr.winnerId === match.id;
        if (won) framesWon += 1;
        const fm = fr.money?.[match.id] ?? 0;
        money += fm;
        if (fm > 0) earned += fm;
        else if (fm < 0) lost += Math.abs(fm);
        bestBreak = Math.max(bestBreak, fr.breaks?.[match.id] ?? 0);
        recentFrames.push({
          id: `${g.id}_${fr.index}`,
          startedAt: fr.startedAt,
          mode: fr.mode,
          score: fr.scores[match.id] ?? 0,
          money: fm,
          won,
        });
      }
    } else {
      money += gNet;
      if (gNet > 0) earned += gNet;
      else if (gNet < 0) lost += Math.abs(gNet);
      framesPlayed += g.frames;
    }
  }

  const livePlayed = liveFrames.filter((f) => player.id in f.scores);
  if (hasLiveSession && livePlayed.length > 0) {
    sessions += 1;
    for (const f of livePlayed) {
      framesPlayed += 1;
      const won = f.winnerId === player.id;
      if (won) framesWon += 1;
      const fm = f.money?.[player.id] ?? 0;
      money += fm;
      if (fm > 0) earned += fm;
      else if (fm < 0) lost += Math.abs(fm);
      bestBreak = Math.max(bestBreak, f.breaks?.[player.id] ?? 0);
      recentFrames.push({
        id: f.id,
        startedAt: f.startedAt,
        mode: f.mode,
        score: f.scores[player.id] ?? 0,
        money: f.money?.[player.id],
        won,
      });
    }
  }

  recentFrames.sort((a, b) => b.startedAt - a.startedAt);

  return {
    framesPlayed,
    framesWon,
    sessions,
    money: Math.round(money * 100) / 100,
    earned: Math.round(earned * 100) / 100,
    lost: Math.round(lost * 100) / 100,
    bestBreak,
    recentFrames: recentFrames.slice(0, 12),
  };
}
