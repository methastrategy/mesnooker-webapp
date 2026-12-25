import { describe, it, expect, beforeEach } from "vitest";
import { useGameStore } from "../gameStore";
import { inferBreakPhase, BreakPhase } from "@/lib/rules";
import type { Player } from "@/types";

const memoryStorage = new Map<string, string>();
if (typeof globalThis.localStorage === "undefined") {
  globalThis.localStorage = {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memoryStorage.set(key, value);
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
    clear: () => {
      memoryStorage.clear();
    },
    key: (index: number) => Array.from(memoryStorage.keys())[index] ?? null,
    get length() {
      return memoryStorage.size;
    },
  };
}

describe("gameStore - paidTransfers persistence and state", () => {
  const p1: Player = { id: "p1", nickname: "Alice", color: "red" };
  const p2: Player = { id: "p2", nickname: "Bob", color: "yellow" };

  beforeEach(() => {
    useGameStore.setState({
      paidTransfers: [],
      players: [p1, p2],
      frames: [],
      events: [],
      session: null,
      history: [],
    });
  });

  it("marks a transfer as paid and avoids duplicates", () => {
    const key = "p1->p2";
    useGameStore.getState().markTransferPaid(key);
    expect(useGameStore.getState().paidTransfers).toEqual([key]);

    // idempotent call
    useGameStore.getState().markTransferPaid(key);
    expect(useGameStore.getState().paidTransfers).toEqual([key]);
  });

  it("undoes a payment by key", () => {
    const k1 = "p1->p2";
    const k2 = "p2->p1";
    useGameStore.getState().markTransferPaid(k1);
    useGameStore.getState().markTransferPaid(k2);
    expect(useGameStore.getState().paidTransfers).toContain(k1);
    expect(useGameStore.getState().paidTransfers).toContain(k2);

    useGameStore.getState().undoTransferPayment(k1);
    expect(useGameStore.getState().paidTransfers).toEqual([k2]);
  });

  it("clears paid transfers", () => {
    useGameStore.getState().markTransferPaid("p1->p2");
    useGameStore.getState().clearPaidTransfers();
    expect(useGameStore.getState().paidTransfers).toEqual([]);
  });

  it("resets paidTransfers on startSession", () => {
    useGameStore.getState().markTransferPaid("p1->p2");
    expect(useGameStore.getState().paidTransfers.length).toBe(1);

    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    expect(useGameStore.getState().paidTransfers).toEqual([]);
  });

  it("guards endFrame against double counting into runningBalance", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Score some points for p1
    useGameStore.getState().pot("red"); // p1 scores 1 point

    // End frame once
    useGameStore.getState().endFrame();
    const balanceOnce = { ...useGameStore.getState().session!.runningBalance };

    // End frame second time (should be guarded by f.endedAt)
    useGameStore.getState().endFrame();
    const balanceTwice = { ...useGameStore.getState().session!.runningBalance };

    expect(balanceTwice).toEqual(balanceOnce);
  });

  it("preserves settlement lifecycle when session is archived and session is null", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    useGameStore.getState().pot("red");
    useGameStore.getState().endFrame();

    const archived = useGameStore.getState().archiveAndReset();
    expect(archived).not.toBeNull();
    expect(useGameStore.getState().session).toBeNull();
    expect(useGameStore.getState().history.length).toBe(1);
    expect(useGameStore.getState().history[0].id).toBe(archived!.id);

    // Toggling payment persists even when session === null (settling debt for ended match)
    const transferKey = `${p2.id}->${p1.id}`;
    useGameStore.getState().markTransferPaid(transferKey);
    expect(useGameStore.getState().paidTransfers).toContain(transferKey);

    useGameStore.getState().undoTransferPayment(transferKey);
    expect(useGameStore.getState().paidTransfers).not.toContain(transferKey);
  });

  it("determines official frame winner by awarded penalty points", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // p1 commits 1 foul (-4 pts), p2 commits 2 fouls (-8 pts)
    useGameStore.getState().applyScoring("foul"); // p1 fouls (-4) -> turn advances to p2
    useGameStore.getState().applyScoring("foul"); // p2 fouls (-4) -> turn advances to p1
    useGameStore.getState().endTurn(); // p1 passes -> turn advances to p2
    useGameStore.getState().applyScoring("foul"); // p2 fouls (-8) -> turn advances to p1

    // Awarded penalty points are 8 for p1 and 4 for p2.
    useGameStore.getState().endFrame();

    const frame = useGameStore.getState().frames[0];
    expect(frame.scores[p1.id]).toBe(8);
    expect(frame.scores[p2.id]).toBe(4);
    // p1 wins on awarded points (8 > 4).
    expect(frame.winnerId).toBe(p1.id);
  });

  it("calculates highest break accurately per active visit only (BUG-03 fix)", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Visit 1 for p1: pots Red (1) + Black (7) = 8 break points
    useGameStore.getState().pot("red");
    useGameStore.getState().pot("black");

    let frame = useGameStore.getState().frames[0];
    expect(frame.breaks[p1.id]).toBe(8);
    expect(frame.highestBreak).toBe(8);

    // End turn for p1 -> passes to p2
    useGameStore.getState().endTurn();

    // p2 misses or plays safe -> end turn -> passes back to p1
    useGameStore.getState().endTurn();

    // Visit 2 for p1: pots Red (1) only
    useGameStore.getState().pot("red");

    const events = useGameStore.getState().events;
    const lastEvent = events[events.length - 1];
    // In visit 2, break is only 1 point, NOT 8 + 1 or counting all events!
    expect(lastEvent.breakValue).toBe(1);

    frame = useGameStore.getState().frames[0];
    // Highest break for p1 in this frame remains 8!
    expect(frame.breaks[p1.id]).toBe(8);
    expect(frame.highestBreak).toBe(8);
  });

  it("supports Free Ball nomination without decrementing remaining reds and enables colour shot next", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Opponent fouls, leaves incoming player snookered -> Referee awards Free Ball
    useGameStore.getState().setFreeBall(true);
    expect(useGameStore.getState().freeBallActive).toBe(true);

    const initialReds = useGameStore.getState().ballCounts.red;
    expect(initialReds).toBe(15);

    // Player nominates and pots Blue as a free ball
    useGameStore.getState().pot("blue");

    // Blue potted as free ball scores +1 point (like a red)
    const frame = useGameStore.getState().frames[0];
    expect(frame.scores[p1.id]).toBe(1);

    // Red ball count on table must NOT be decremented!
    expect(useGameStore.getState().ballCounts.red).toBe(15);
    // freeBallActive resets to false after shot
    expect(useGameStore.getState().freeBallActive).toBe(false);

    // Free ball acted as a red: next shot must transition to BreakPhase.COLOUR!
    const events = useGameStore.getState().events;
    const phase = inferBreakPhase(events, p1.id);
    expect(phase).toBe(BreakPhase.COLOUR);

    // Shooter can now pot a colour (e.g. Pink = 6)
    useGameStore.getState().pot("pink");
    expect(useGameStore.getState().frames[0].scores[p1.id]).toBe(7); // 1 + 6 = 7
  });

  it("supports foul with specific penalty and Play Again option", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Player 1 commits a foul involving the Pink ball (-6 pts) and p2 elects Play Again
    useGameStore.getState().foulWithOptions({ points: 6, playAgain: true });

    const frame = useGameStore.getState().frames[0];
    expect(frame.scores[p1.id]).toBe(0);
    expect(frame.scores[p2.id]).toBe(6);
    // Play Again was elected: shooterIndex remains 0 (p1 shoots again!)
    expect(useGameStore.getState().shooterIndex).toBe(0);

    // Now p1 fouls on black (-7 pts) normally (without Play Again)
    useGameStore.getState().foulWithOptions({ points: 7, playAgain: false });
    expect(frame.scores[p1.id]).toBe(0);
    expect(frame.scores[p2.id]).toBe(13);
    // Turn passes to p2
    expect(useGameStore.getState().shooterIndex).toBe(1);
  });

  it("supports standalone playAgain targeting the violator and prevents cycling", () => {
    const p3: Player = { id: "p3", nickname: "Charlie", color: "green" };
    useGameStore.getState().startSession({
      players: [p1, p2, p3],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // p1 commits a standard foul via applyScoring -> turn auto-advances to p2
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().shooterIndex).toBe(1); // p2's turn

    // p2 elects playAgain from MoreActionsSheet -> switches back to p1 (who fouled)
    useGameStore.getState().playAgain();
    expect(useGameStore.getState().shooterIndex).toBe(0);

    // Tapping playAgain again while p1 is already shooting must NOT jump to p3!
    useGameStore.getState().playAgain();
    expect(useGameStore.getState().shooterIndex).toBe(0);
  });

  it("supports Re-rack to restart frame at 0-0 without settlement", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    useGameStore.getState().pot("red");
    useGameStore.getState().pot("black");
    expect(useGameStore.getState().frames[0].scores[p1.id]).toBe(8);

    // Both players agree to re-rack
    useGameStore.getState().rerack();

    const frame = useGameStore.getState().frames[0];
    expect(frame.scores[p1.id]).toBe(0);
    expect(frame.scores[p2.id]).toBe(0);
    expect(useGameStore.getState().ballCounts.red).toBe(15);
    expect(useGameStore.getState().session!.runningBalance[p1.id]).toBe(0);
  });

  it("supports Concede frame awarding win to leading player with or without explicit ID", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    useGameStore.getState().pot("red"); // p1 scores 1
    useGameStore.getState().pot("black"); // p1 scores 7 (total 8)
    useGameStore.getState().endTurn(); // pass to p2 (score 0)

    // Case 1: p2 concedes explicitly
    useGameStore.getState().concede(p2.id);
    let frame = useGameStore.getState().frames[0];
    expect(frame.endedAt).toBeDefined();
    expect(frame.winnerId).toBe(p1.id);

    // Resume frame to test Case 2
    useGameStore.getState().resumeFrame();

    // Case 2: Concede called without arguments from UI while p1 (leader) is shooter
    useGameStore.getState().setShooterManual(0); // p1 is shooter with 8 points
    useGameStore.getState().concede(); // opponent concedes to the leader
    frame = useGameStore.getState().frames[0];
    expect(frame.endedAt).toBeDefined();
    expect(frame.winnerId).toBe(p1.id);
  });

  it("supports Respot Black when tied, and crowns winner on pot or foul", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Tied frame concluded
    useGameStore.getState().frames[0].scores = { [p1.id]: 20, [p2.id]: 20 };
    useGameStore.getState().endFrame();

    expect(useGameStore.getState().frames[0].endedAt).toBeDefined();
    expect(useGameStore.getState().frames[0].winnerId).toBeUndefined(); // tied

    // Trigger Respot Black
    useGameStore.getState().respotBlack();

    let frame = useGameStore.getState().frames[0];
    expect(frame.endedAt).toBeUndefined();
    expect(useGameStore.getState().ballCounts.black).toBe(1);
    expect(useGameStore.getState().ballCounts.red).toBe(0);

    // p1 pots the respotted black -> auto-ends and crowns p1
    useGameStore.getState().pot("black");
    frame = useGameStore.getState().frames[0];
    expect(frame.endedAt).toBeDefined();
    expect(frame.scores[p1.id]).toBe(27);
    expect(frame.winnerId).toBe(p1.id);
  });

  it("auto-ends on black when snooker miss is committed on the final black", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 0,
    });

    // Leave only black ball
    useGameStore.getState().ballCounts = {
      red: 0, yellow: 0, green: 0, brown: 0, blue: 0, pink: 0, black: 1,
    };
    useGameStore.getState().frames[0].scores = { [p1.id]: 10, [p2.id]: 10 };

    // p1 commits a miss on the black ball
    useGameStore.getState().applyScoring("miss");

    const frame = useGameStore.getState().frames[0];
    expect(frame.endedAt).toBeDefined();
    expect(frame.scores[p1.id]).toBe(10);
    expect(frame.scores[p2.id]).toBe(17);
    expect(frame.winnerId).toBe(p2.id); // p2 wins!
  });

  it("does not leak highest break across frame boundaries", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    // Frame 1: p1 pots red (1) + black (7) = 8
    useGameStore.getState().pot("red");
    useGameStore.getState().pot("black");
    useGameStore.getState().endFrame();

    // Start Frame 2
    useGameStore.getState().newFrame();
    expect(useGameStore.getState().frames.length).toBe(2);

    // Frame 2 opener is p2 (rotation rule: p2 opens Frame 2 as index 0)
    const shooter = useGameStore.getState().players[0];
    expect(shooter.id).toBe(p2.id);

    // Frame 2: shooter pots red (1) only
    useGameStore.getState().pot("red");
    const events = useGameStore.getState().events;
    const lastEvent = events[events.length - 1];

    // Frame 2 break must be 1, isolated from Frame 1
    expect(lastEvent.breakValue).toBe(1);
    const frame2 = useGameStore.getState().frames[1];
    expect(frame2.breaks[p2.id]).toBe(1);
    expect(frame2.highestBreak).toBe(1);
  });

  it("updates player promptpay ID cleanly", () => {
    useGameStore.getState().startSession({
      players: [p1, p2],
      mode: "points",
      moneyRate: 10,
      moneyPer: "point",
      redCount: 15,
    });

    useGameStore.getState().updatePlayerPromptPay(p1.id, "081-234-5678");
    const player = useGameStore.getState().players.find((p) => p.id === p1.id);
    expect(player?.promptpayId).toBe("081-234-5678");
  });
});

describe("V2 house replay and black penalties", () => {
  const players: Player[] = [
    { id: "a", nickname: "A", color: "red" },
    { id: "b", nickname: "B", color: "yellow" },
    { id: "c", nickname: "C", color: "green" },
  ];
  const start = () => {
    useGameStore.getState().resetCustomRules();
    useGameStore.getState().startSession({ players, mode: "balls", moneyRate: 10, moneyPer: "ball", redCount: 6 });
  };
  const finalBlack = () => useGameStore.setState({
    ballCounts: { red: 0, yellow: 0, green: 0, brown: 0, blue: 0, pink: 0, black: 1 },
  });
  it("keeps the original foul with C and replay pot/foul with B, then returns B", () => {
    start();
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().shooterIndex).toBe(1);
    useGameStore.getState().playAgain();
    expect(useGameStore.getState().shooterIndex).toBe(0);
    useGameStore.getState().pot("red");
    useGameStore.getState().pot("yellow");
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().shooterIndex).toBe(1);
    const scores = useGameStore.getState().events.filter(e => e.points !== 0);
    expect(scores.map(e => [e.points, e.targetId])).toEqual([[-2, "c"], [1, "b"], [1, "b"], [-2, "b"]]);
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: -20, b: 0, c: 20 });
  });
  it("converts a replay clean miss into normal foul and ignores solve bonus", () => {
    start();
    useGameStore.getState().applyScoring("miss", "c");
    useGameStore.getState().playAgain();
    useGameStore.getState().applyScoring("solve");
    expect(useGameStore.getState().frames[0].scores.a).toBe(-1);
    useGameStore.getState().applyScoring("miss");
    expect(useGameStore.getState().frames[0].scores.a).toBe(-3);
    expect(useGameStore.getState().shooterIndex).toBe(1);
  });
  it("returns to B on a legal non-pot and supports undo of replay context", () => {
    start();
    useGameStore.getState().applyScoring("foul");
    useGameStore.getState().playAgain();
    useGameStore.getState().pot("red");
    useGameStore.getState().endTurn();
    expect(useGameStore.getState().shooterIndex).toBe(1);
    useGameStore.getState().undo();
    expect(useGameStore.getState().frames[0].replayVisit?.requesterId).toBe("b");
    expect(useGameStore.getState().shooterIndex).toBe(0);
  });
  it("charges -4 on the final sole black and keeps the clean miss at -1", () => {
    start(); finalBlack();
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().frames[0].scores.a).toBe(-4);
    expect(useGameStore.getState().session?.nextFrameFirstShooter).toBe(0);
    start(); finalBlack();
    useGameStore.getState().applyScoring("miss", "c");
    expect(useGameStore.getState().frames[0].scores.a).toBe(-1);
    expect(useGameStore.getState().frames[0].endedAt).toBeUndefined();
  });
  it.each([2, 3, 4, 5])("applies the ×%i black multiplier once without duplicating ball removal", (factor) => {
    start(); finalBlack();
    useGameStore.getState().pot("black", factor);
    const state = useGameStore.getState();
    expect(state.frames[0].scores.a).toBe(2 * factor);
    expect(state.ballCounts.black).toBe(0);
    expect(state.events.find(e => e.type === "pot")?.multiplier).toBe(factor);
    expect(state.session?.runningBalance).toEqual({ a: 20 * factor, b: 0, c: -20 * factor });
    start(); finalBlack();
    useGameStore.getState().foulWithOptions({ multiplier: factor });
    expect(useGameStore.getState().frames[0].scores.a).toBe(-4 * factor);
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: -40 * factor, b: 0, c: 40 * factor });
  });

  it("does not allow a positive black-and-white multiplier while other balls remain", () => {
    start();
    useGameStore.getState().pot("red");
    useGameStore.getState().pot("black", 5);
    expect(useGameStore.getState().frames[0].scores.a).toBe(1);
    expect(useGameStore.getState().events).toHaveLength(1);
  });

  it.each([["miss", -1], ["foul", -2]] as const)("charges a house escape %s to the selected setter", (kind, penalty) => {
    start();
    useGameStore.getState().applyScoring(kind, "b");
    expect(useGameStore.getState().events[0].targetId).toBe("b");
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: penalty * 10, b: -penalty * 10, c: 0 });
  });

  it("records a pot and escape bonus with different counterparties and undoes both together", () => {
    start();
    useGameStore.getState().pot("red", 1, "b");
    const state = useGameStore.getState();
    const [bonus, pot] = state.events;
    expect(bonus).toMatchObject({ type: "snooker_hit", points: 1, targetId: "b", relatedPotId: pot.id });
    expect(pot).toMatchObject({ type: "pot", points: 1, targetId: "c" });
    expect(state.frames[0].scores.a).toBe(2);
    expect(state.frames[0].breaks.a).toBe(1);
    expect(state.ballCounts.red).toBe(5);
    state.undo();
    expect(useGameStore.getState().events).toEqual([]);
    expect(useGameStore.getState().ballCounts.red).toBe(6);
    useGameStore.getState().redo();
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: 20, b: -10, c: -10 });
  });

  it("invalidates an unused replay offer when turn order is changed", () => {
    start();
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().frames[0].replayOffer?.requesterId).toBe("b");
    useGameStore.getState().toggleReverse();
    useGameStore.getState().playAgain();
    expect(useGameStore.getState().shooterIndex).toBe(1);
    expect(useGameStore.getState().frames[0].replayOffer).toBeUndefined();
  });

  it("keeps the match rate and mode when defaults are changed during play", () => {
    start();
    useGameStore.getState().pot("red");
    useGameStore.getState().setMoneyRate(50);
    useGameStore.getState().setMode("points");
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: 10, b: 0, c: -10 });
    useGameStore.getState().newFrame();
    expect(useGameStore.getState().frames.at(-1)?.mode).toBe("balls");
  });
});

describe("official points scoring", () => {
  const a: Player = { id: "a", nickname: "A", color: "red" };
  const b: Player = { id: "b", nickname: "B", color: "yellow" };
  it("awards the opponent four points, no escape bonus, and reconciles the ledger", () => {
    const st = useGameStore.getState();
    st.startSession({ players: [a,b], mode: "points", moneyRate: 10, moneyPer: "point", redCount: 6 });
    useGameStore.getState().applyScoring("foul");
    expect(useGameStore.getState().frames[0].scores).toEqual({ a: 0, b: 4 });
    useGameStore.getState().applyScoring("solve");
    expect(useGameStore.getState().frames[0].scores).toEqual({ a: 0, b: 4 });
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: -40, b: 40 });
  });

  it.each(["quick", "detailed"])("deducts a %s foul from the striker against the same target with three players", (entry) => {
    const c: Player = { id: "c", nickname: "C", color: "green" };
    useGameStore.getState().startSession({ players: [a, b, c], mode: "points", moneyRate: 10, moneyPer: "point", redCount: 6 });
    useGameStore.getState().pot("red");
    if (entry === "quick") useGameStore.getState().applyScoring("foul");
    else useGameStore.getState().foulWithOptions({ points: 4 });
    const state = useGameStore.getState();
    expect(state.frames[0].scores).toEqual({ a: -3, b: 0, c: 0 });
    expect(state.events.find(event => event.type === "foul")).toMatchObject({ targetId: "c", points: -4 });
    expect(state.shooterIndex).toBe(1);
    state.endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: -30, b: 0, c: 30 });
  });
});

describe("actual snooker setter", () => {
  it("awards +1 from the explicitly selected setter, not the normal target", () => {
    const players: Player[] = [
      { id: "a", nickname: "A", color: "red" },
      { id: "b", nickname: "B", color: "yellow" },
      { id: "c", nickname: "C", color: "green" },
    ];
    useGameStore.getState().startSession({ players, mode: "balls", moneyRate: 10, moneyPer: "ball", redCount: 6 });
    useGameStore.getState().applyScoring("solve", "b");
    const event = useGameStore.getState().events.find(e => e.type === "snooker_hit");
    expect(event?.targetId).toBe("b");
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ a: 10, b: -10, c: 0 });
  });
});

describe("archived settlement integrity", () => {
  it("rejects invalid and duplicate confirmations and protects confirmed obligations from fee edits", () => {
    const a: Player = { id: "settle-a", nickname: "A", color: "red" };
    const b: Player = { id: "settle-b", nickname: "B", color: "yellow" };
    useGameStore.getState().startSession({ players: [a,b], mode: "balls", moneyRate: 10, moneyPer: "ball", redCount: 6 });
    useGameStore.getState().pot("red");
    useGameStore.getState().endFrame();
    const archived = useGameStore.getState().archiveAndReset()!;
    const game = () => useGameStore.getState().history.find(g => g.id === archived.id)!;
    const confirm = (amount: number) => useGameStore.getState().confirmArchivedPayment(archived.id, b.id, a.id, amount);
    confirm(-1000);
    confirm(500);
    expect(game().payments ?? []).toHaveLength(0);
    confirm(1000);
    confirm(1000);
    confirm(2000);
    expect(game().payments).toHaveLength(1);
    expect(game().payments?.[0].amountSatang).toBe(1000);
    const fee = game().tableFee;
    useGameStore.getState().setArchivedTableFee(archived.id, 100, a.id);
    expect(game().tableFee).toBe(fee);
    useGameStore.getState().undoArchivedPayment(archived.id, b.id, a.id, 1000);
    useGameStore.getState().setArchivedTableFee(archived.id, 100, a.id);
    expect(game().tableFee).toBe(100);
  });
});

describe("store consistency and JSON backup import", () => {
  it("keeps session.players in sync after renamePlayer and newFrame rotation", () => {
    const players: Player[] = [
      { id: "p1", nickname: "Alpha", color: "red" },
      { id: "p2", nickname: "Beta", color: "yellow" },
      { id: "p3", nickname: "Gamma", color: "green" },
    ];
    useGameStore.getState().startSession({ players, mode: "balls", moneyRate: 10, moneyPer: "ball", redCount: 6 });
    useGameStore.getState().renamePlayer("p1", "AlphaRenamed");
    expect(useGameStore.getState().session?.players.find((p) => p.id === "p1")?.nickname).toBe("AlphaRenamed");

    useGameStore.getState().endFrameWithOpener(1);
    useGameStore.getState().newFrame();
    expect(useGameStore.getState().session?.players.map((p) => p.id)).toEqual(
      useGameStore.getState().players.map((p) => p.id)
    );
  });

  it("avoids floating-point drift on resumeFrame and respotBlack with decimal rates", () => {
    const players: Player[] = [
      { id: "p1", nickname: "A", color: "red" },
      { id: "p2", nickname: "B", color: "yellow" },
    ];
    useGameStore.getState().startSession({ players, mode: "points", moneyRate: 0.3, moneyPer: "point", redCount: 6 });
    useGameStore.getState().pot("red");
    useGameStore.getState().endFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ p1: 0.3, p2: -0.3 });
    useGameStore.getState().resumeFrame();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ p1: 0, p2: 0 });
    useGameStore.getState().endFrame();
    useGameStore.getState().respotBlack();
    expect(useGameStore.getState().session?.runningBalance).toEqual({ p1: 0, p2: 0 });
  });

  it("validates, imports, and deduplicates JSON backups safely", () => {
    useGameStore.getState().clearHistory();
    expect(useGameStore.getState().importBackup(null).ok).toBe(false);
    expect(useGameStore.getState().importBackup({ history: "bad" }).ok).toBe(false);
    expect(useGameStore.getState().importBackup({ history: [{ id: "broken" }] }).ok).toBe(false);

    const payload = {
      history: [
        {
          id: "backup-1",
          endedAt: 1_700_000_500_000,
          mode: "balls",
          moneyRate: 10,
          moneyPer: "ball",
          redCount: 6,
          tableFee: 0,
          players: [
            { id: "a", nickname: "Metha", color: "red" },
            { id: "b", nickname: "Oum", color: "yellow" },
          ],
          rawBalances: { a: 50, b: -50 },
          balances: { a: 50, b: -50 },
          frames: 1,
          totalPoints: 10,
        },
      ],
      customRules: {
        balls: {
          balls: { red: 1, yellow: 1, green: 1, brown: 3, blue: 1, pink: 1, black: 3 },
          foul: -3,
          miss: -2,
        },
      },
    };

    const first = useGameStore.getState().importBackup(payload);
    expect(first).toEqual({ ok: true, importedGames: 1 });
    expect(useGameStore.getState().history).toHaveLength(1);
    expect(useGameStore.getState().customRules.balls.balls.black).toBe(3);
    expect(useGameStore.getState().customRules.balls.miss).toBe(-2);

    // Re-importing the same backup does not create duplicate games
    const second = useGameStore.getState().importBackup(payload);
    expect(second).toEqual({ ok: true, importedGames: 0 });
    expect(useGameStore.getState().history).toHaveLength(1);
    useGameStore.getState().resetCustomRules();
  });
});
