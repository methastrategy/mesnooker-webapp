import { describe, expect, it } from "vitest";
import {
  aggregateHistoryStats,
  computePlayerProfile,
  gameHasPlayerKey,
  playerIdentityKey,
  uniqueHistoryPlayers,
} from "@/lib/analytics";
import type { ArchivedGame, Player } from "@/types";

function makeGame(overrides: Partial<ArchivedGame>): ArchivedGame {
  return {
    id: "g1",
    endedAt: 1_700_000_000_000,
    mode: "balls",
    moneyRate: 10,
    moneyPer: "ball",
    redCount: 6,
    tableFee: 0,
    players: [
      { id: "p1", nickname: "Metha", color: "red" },
      { id: "p2", nickname: "Oum", color: "yellow" },
    ],
    rawBalances: { p1: 100, p2: -100 },
    balances: { p1: 100, p2: -100 },
    frames: 1,
    totalPoints: 20,
    ...overrides,
  };
}

describe("cross-session analytics", () => {
  it("merges the same player across sessions even when each session generates new UUIDs", () => {
    const g2 = makeGame({
      id: "g2",
      endedAt: 1_700_000_200_000,
      players: [
        { id: "new-a", nickname: "  metha ", color: "red" },
        { id: "new-b", nickname: "Oum", color: "yellow" },
      ],
      rawBalances: { "new-a": -40, "new-b": 40 },
      balances: { "new-a": -40, "new-b": 40 },
      totalPoints: 15,
    });
    const g1 = makeGame({
      id: "g1",
      endedAt: 1_700_000_100_000,
      players: [
        { id: "old-a", nickname: "Metha", color: "red" },
        { id: "old-b", nickname: "Oum", color: "yellow" },
      ],
      rawBalances: { "old-a": 100, "old-b": -100 },
      balances: { "old-a": 100, "old-b": -100 },
      totalPoints: 20,
    });

    const stats = aggregateHistoryStats([g2, g1]);
    expect(stats.totalPlayers).toBe(2);
    const metha = stats.rows.find((r) => r.key === "metha")!;
    const oum = stats.rows.find((r) => r.key === "oum")!;
    expect(metha.games).toBe(2);
    expect(metha.wins).toBe(1);
    expect(metha.net).toBe(60);
    expect(oum.games).toBe(2);
    expect(oum.wins).toBe(1);
    expect(oum.net).toBe(-60);

    // Trend chart connects across both chronological games under the same key
    expect(stats.trendData).toEqual([
      { game: 1, metha: 100, oum: -100 },
      { game: 2, metha: 60, oum: -60 },
    ]);

    expect(uniqueHistoryPlayers([g2, g1]).map((e) => e.key)).toEqual(["metha", "oum"]);
    expect(gameHasPlayerKey(g1, "metha")).toBe(true);
    expect(gameHasPlayerKey(g2, "metha")).toBe(true);
  });

  it("does not falsely award a win in a 0-0 draw", () => {
    const draw = makeGame({
      id: "draw-1",
      rawBalances: { p1: 0, p2: 0 },
      balances: { p1: 0, p2: 0 },
      totalPoints: 0,
    });
    const stats = aggregateHistoryStats([draw]);
    expect(stats.topWins).toBe(0);
    expect(stats.rows.every((r) => r.wins === 0)).toBe(true);
  });

  it("excludes unresolved table fees via archivedSettlementBalances", () => {
    const unresolved = makeGame({
      id: "fee-unresolved",
      tableFee: 100,
      tableFeePayerId: undefined,
      rawBalances: { p1: 50, p2: -50 },
      balances: { p1: 0, p2: -100 }, // stale pre-fix balance
    });
    const stats = aggregateHistoryStats([unresolved]);
    expect(stats.rows.find((r) => r.key === "metha")?.net).toBe(50);
    expect(stats.rows.find((r) => r.key === "oum")?.net).toBe(-50);
  });

  it("computes player profile totals across archived history and live frames", () => {
    const player: Player = { id: "live-1", nickname: "Metha", color: "red" };
    const archived = makeGame({
      id: "hist-1",
      players: [
        { id: "old-1", nickname: "Metha", color: "red" },
        { id: "old-2", nickname: "Oum", color: "yellow" },
      ],
      rawBalances: { "old-1": 80, "old-2": -80 },
      balances: { "old-1": 80, "old-2": -80 },
      frameDetails: [
        {
          index: 0,
          startedAt: 1_700_000_000_000,
          endedAt: 1_700_000_050_000,
          mode: "balls",
          scores: { "old-1": 8, "old-2": 0 },
          money: { "old-1": 80, "old-2": -80 },
          winnerId: "old-1",
          highestBreak: 5,
          breaks: { "old-1": 5, "old-2": 0 },
          fouls: { "old-1": 0, "old-2": 0 },
          snookerMisses: { "old-1": 0, "old-2": 0 },
          snookerHits: { "old-1": 0, "old-2": 0 },
          potted: {},
          totalPotted: { red: 6, yellow: 0, green: 0, brown: 1, blue: 0, pink: 0, black: 0 },
        },
      ],
    });
    const profile = computePlayerProfile(player, [], [archived], false);
    expect(playerIdentityKey(player)).toBe("metha");
    expect(profile.sessions).toBe(1);
    expect(profile.framesPlayed).toBe(1);
    expect(profile.framesWon).toBe(1);
    expect(profile.bestBreak).toBe(5);
    expect(profile.money).toBe(80);
    expect(profile.earned).toBe(80);
    expect(profile.lost).toBe(0);
  });
});
