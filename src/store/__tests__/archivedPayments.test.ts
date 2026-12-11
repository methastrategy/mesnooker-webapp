import { beforeEach, describe, expect, it } from "vitest";
import { migrateGameState, useGameStore } from "../gameStore";
import type { Player } from "@/types";

const players: Player[] = [
  { id: "a", nickname: "A", color: "red" },
  { id: "b", nickname: "B", color: "yellow" },
];

describe("archived settlement", () => {
  beforeEach(() => {
    useGameStore.setState({ session: null, frames: [], events: [], history: [], paidTransfers: [] });
    useGameStore.getState().startSession({ players, mode: "points", moneyRate: 10, moneyPer: "point", redCount: 15 });
    useGameStore.getState().pot("red");
    useGameStore.getState().endFrame();
    useGameStore.getState().archiveAndReset();
  });

  it("stores PromptPay on the archived recipient after the active roster is cleared", () => {
    const id = useGameStore.getState().history[0].id;
    useGameStore.getState().updateArchivedPromptPay(id, "a", "081-234-5678");
    expect(useGameStore.getState().history[0].players[0].promptpayId).toBe("081-234-5678");
    expect(useGameStore.getState().players).toEqual([]);
  });

  it("requires explicit correction before confirming a changed obligation", () => {
    const id = useGameStore.getState().history[0].id;
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1000);
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1000);
    expect(useGameStore.getState().history[0].payments).toHaveLength(1);
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1200);
    let records = useGameStore.getState().history[0].payments!;
    expect(records).toHaveLength(1);
    expect(records[0].amountSatang).toBe(1000);
    expect(records[0].reversedAt).toBeUndefined();

    // Explicit correction, then recompute a real obligation (10 + 4/2).
    useGameStore.getState().undoArchivedPayment(id, "b", "a", 1000);
    useGameStore.getState().setArchivedTableFee(id, 4, "a");
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1200);
    records = useGameStore.getState().history[0].payments!;
    expect(records).toHaveLength(2);
    expect(records[0].amountSatang).toBe(1000);
    expect(records[0].reversedAt).toBeDefined();
    expect(records[1].amountSatang).toBe(1200);
    useGameStore.getState().undoArchivedPayment(id, "b", "a", 1200);
    records = useGameStore.getState().history[0].payments!;
    expect(records[1].reversedAt).toBeDefined();
  });

  it("migrates a legacy paid marker without assuming its amount", () => {
    const state = useGameStore.getState();
    const migrated = migrateGameState({ ...state, paidTransfers: ["b->a"] });
    expect(migrated.history[0].payments).toContainEqual({
      fromPlayerId: "b", toPlayerId: "a", amountSatang: null, confirmedAt: null,
    });
  });

  it("finalizes a live frame exactly once when ending and archiving a session", () => {
    useGameStore.getState().startSession({ players, mode: "points", moneyRate: 10, moneyPer: "point", redCount: 15 });
    useGameStore.getState().pot("red");
    const ended = useGameStore.getState().endSession();
    expect(ended?.runningBalance).toEqual({ a: 10, b: -10 });
    expect(useGameStore.getState().frames[0].winnerId).toBe("a");
    useGameStore.getState().endSession();
    const archived = useGameStore.getState().archiveAndReset();
    expect(archived?.rawBalances).toEqual({ a: 10, b: -10 });
  });

  it("finalizes a directly archived live frame with its winner and balance", () => {
    useGameStore.getState().startSession({ players, mode: "points", moneyRate: 10, moneyPer: "point", redCount: 15 });
    useGameStore.getState().pot("red");
    const archived = useGameStore.getState().archiveAndReset();
    expect(archived?.rawBalances).toEqual({ a: 10, b: -10 });
    expect(archived?.frameDetails?.[0].winnerId).toBe("a");
  });

  it("blocks legacy unknown payment amounts until explicitly corrected", () => {
    const state = useGameStore.getState();
    const migrated = migrateGameState({ ...state, paidTransfers: ["b->a"] });
    useGameStore.setState({ history: migrated.history });
    const id = migrated.history[0].id;
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1000);
    expect(useGameStore.getState().history[0].payments).toHaveLength(1);
    useGameStore.getState().undoArchivedPayment(id, "b", "a", null);
    useGameStore.getState().confirmArchivedPayment(id, "b", "a", 1000);
    expect(useGameStore.getState().history[0].payments).toHaveLength(2);
    expect(useGameStore.getState().history[0].payments?.[0].reversedAt).toBeDefined();
  });

});
