import { describe, expect, it } from "vitest";
import {
  applyAction,
  autoTurn,
  beginNextRound,
  createMatch,
  playerById,
  replay,
  turnPlayer,
  type GameState,
  type PlayerInit,
  type ReplayStep,
} from "../src/index.js";

const TWO: PlayerInit[] = [
  { id: "p1", name: "Ada" },
  { id: "p2", name: "Blaise" },
];

const THREE: PlayerInit[] = [
  { id: "p1", name: "Ada" },
  { id: "p2", name: "Blaise" },
  { id: "p3", name: "Curie" },
];

// Totals: LOW = 5, MID = 16, HIGH = 60.
const LOW = ["d0-S-A", "d0-H-A", "d0-D-A", "d0-C-A", "d1-S-A"];
const MID = ["d0-S-2", "d0-H-2", "d0-D-3", "d0-C-4", "d1-S-5"];
const HIGH = ["d0-S-K", "d0-H-K", "d0-D-K", "d0-C-K", "d1-S-K", "d1-H-K"];
const SHOW_SEVEN = ["d1-H-A", "d1-D-A", "d1-C-A", "d0-S-2", "d0-H-2"];
const TIE_LOW_A = ["d0-S-A", "d0-H-A", "d0-S-2", "d0-H-2", "d0-D-2", "d0-C-2"];
const TIE_LOW_B = ["d1-S-A", "d1-H-A", "d1-S-2", "d1-H-2", "d1-D-2", "d1-C-2"];

function twoPlayerMatch(options = {}): GameState {
  return createMatch("test-seed", TWO, options).state;
}

function setHands(state: GameState, hands: Record<string, string[]>): GameState {
  for (const [id, hand] of Object.entries(hands)) {
    state.hands[id] = [...hand];
  }
  return state;
}

describe("match setup", () => {
  it("deals thirteen cards to each player, flips one open card and tops the deck with a joker", () => {
    const state = twoPlayerMatch();
    expect(state.phase).toBe("playing");
    expect(state.round).toBe(1);
    expect(state.players).toHaveLength(2);
    expect(Object.values(state.hands).every((hand) => hand.length === 13)).toBe(true);
    expect(state.discardPile).toHaveLength(1);
    expect(state.drawPile).toHaveLength(106 - 26 - 1);
    expect(state.jokerOnTop).toBe(true);
    expect(state.drawPile.at(-1)).toMatch(/^joker-/);
  });

  it("uses every card exactly once at the deal", () => {
    const state = twoPlayerMatch();
    const all = [...Object.values(state.hands).flat(), ...state.drawPile, ...state.discardPile];
    expect(all).toHaveLength(106);
    expect(new Set(all).size).toBe(106);
  });

  it("gives the first turn to the seat after the dealer", () => {
    const state = twoPlayerMatch();
    expect(state.dealerSeat).toBe(0);
    expect(state.turnSeat).toBe(1);
    expect(turnPlayer(state)?.id).toBe("p2");
    expect(state.turnStage).toBe("drop");
  });

  it("rejects invalid player counts and duplicate ids", () => {
    expect(() => createMatch("s", [TWO[0]!])).toThrow(/between 2 and 6/);
    expect(() => createMatch("s", [...TWO, ...TWO, ...TWO, ...TWO])).toThrow(/between 2 and 6/);
    expect(() => createMatch("s", [TWO[0]!, TWO[0]!])).toThrow(/unique/);
  });

  it("rejects invalid configuration", () => {
    expect(() => twoPlayerMatch({ handSize: 0 })).toThrow(/handSize/);
    expect(() => twoPlayerMatch({ targetScore: 0 })).toThrow(/targetScore/);
    expect(() => twoPlayerMatch({ turnLimitPerPlayer: 0 })).toThrow(/turnLimitPerPlayer/);
  });
});

describe("turn rules", () => {
  it("requires a drop before picking up a card", () => {
    const state = twoPlayerMatch();
    expect(() => applyAction(state, { type: "pick", playerId: "p2", source: "deck" })).toThrow(
      /drop a card before picking/i,
    );
  });

  it("rejects acting out of turn", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p1![0]!;
    expect(() => applyAction(state, { type: "drop", playerId: "p1", cardIds: [card] })).toThrow(
      /not this player's turn/i,
    );
  });

  it("rejects dropping a card that is not in hand", () => {
    const state = twoPlayerMatch();
    const notHeld = state.drawPile[0]!;
    expect(() => applyAction(state, { type: "drop", playerId: "p2", cardIds: [notHeld] })).toThrow(
      /not in your hand/,
    );
  });

  it("rejects duplicate cards and mixed-rank groups", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p2![0]!;
    expect(() =>
      applyAction(state, { type: "drop", playerId: "p2", cardIds: [card, card] }),
    ).toThrow(/distinct/);

    state.hands.p2 = ["d0-S-9", "d0-H-8", "d0-S-A"];
    expect(() =>
      applyAction(state, { type: "drop", playerId: "p2", cardIds: ["d0-S-9", "d0-H-8"] }),
    ).toThrow(/single rank/i);
  });

  it("drops one card, then picks from the closed deck and passes the turn", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p2![0]!;
    const dropped = applyAction(state, { type: "drop", playerId: "p2", cardIds: [card] });
    expect(dropped.events[0]).toMatchObject({
      type: "dropped",
      playerId: "p2",
      cardIds: [card],
      pickRequired: true,
    });
    expect(dropped.state.hands.p2).toHaveLength(12);
    expect(dropped.state.pendingDrop).toEqual([card]);
    expect(dropped.state.discardPile).not.toContain(card);
    expect(dropped.state.turnStage).toBe("pick");

    const picked = applyAction(dropped.state, { type: "pick", playerId: "p2", source: "deck" });
    expect(picked.state.hands.p2).toHaveLength(13);
    expect(picked.state.pendingDrop).toEqual([]);
    expect(picked.state.discardPile.at(-1)).toBe(card);
    expect(picked.state.turnStage).toBe("drop");
    expect(picked.state.turnSeat).toBe(0);
    expect(picked.events.some((event) => event.type === "turn_started")).toBe(true);
  });

  it("draws the joker that was placed on top of the deck when picking", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p2![0]!;
    const dropped = applyAction(state, { type: "drop", playerId: "p2", cardIds: [card] }).state;
    const result = applyAction(dropped, { type: "pick", playerId: "p2", source: "deck" });
    const picked = result.events[0];
    expect(picked).toMatchObject({ type: "picked", source: "deck" });
    expect((picked as { cardId: string }).cardId).toMatch(/^joker-/);
    expect(result.state.jokerOnTop).toBe(false);
  });

  it("takes the previous open card and then commits the pending drop", () => {
    const state = twoPlayerMatch();
    state.discardPile = ["d0-S-2"];
    state.hands.p2 = ["d0-S-9", "d0-H-9", "d0-S-A", "d1-H-3"];

    const dropped = applyAction(state, {
      type: "drop",
      playerId: "p2",
      cardIds: ["d0-S-9", "d0-H-9"],
    });
    expect(dropped.state.pendingDrop).toEqual(["d0-H-9", "d0-S-9"]);
    expect(dropped.state.discardPile).toEqual(["d0-S-2"]);

    const picked = applyAction(dropped.state, { type: "pick", playerId: "p2", source: "open" });
    expect(picked.state.hands.p2).toEqual(["d0-S-A", "d1-H-3", "d0-S-2"]);
    expect(picked.state.discardPile).toEqual(["d0-H-9", "d0-S-9"]);
    expect(picked.state.pendingDrop).toEqual([]);
    expect(picked.events[0]).toMatchObject({ type: "picked", source: "open", cardId: "d0-S-2" });
  });

  it("ends the turn without a pick when three or more of a rank are dropped", () => {
    const state = twoPlayerMatch();
    state.hands.p2 = ["d0-S-9", "d0-H-9", "d1-D-9", "d0-S-A"];
    const result = applyAction(state, {
      type: "drop",
      playerId: "p2",
      cardIds: ["d0-S-9", "d0-H-9", "d1-D-9"],
    });
    expect(result.events[0]).toMatchObject({ type: "dropped", pickRequired: false });
    expect(result.state.hands.p2).toEqual(["d0-S-A"]);
    expect(result.state.pendingDrop).toEqual([]);
    expect(result.state.discardPile).toEqual(
      expect.arrayContaining(["d0-S-9", "d0-H-9", "d1-D-9"]),
    );
    expect(result.state.turnsTaken).toBe(1);
    expect(result.state.turnSeat).toBe(0);
  });

  it("rejects a second pick once the turn has moved on", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p2![0]!;
    const dropped = applyAction(state, { type: "drop", playerId: "p2", cardIds: [card] }).state;
    const picked = applyAction(dropped, { type: "pick", playerId: "p2", source: "deck" }).state;
    expect(() => applyAction(picked, { type: "pick", playerId: "p1", source: "deck" })).toThrow(
      /drop a card before picking/i,
    );
  });

  it("rejects a show above ten points", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: MID });
    expect(() => applyAction(state, { type: "show", playerId: "p2" })).toThrow(
      /10 points or fewer/i,
    );
  });

  it("only permits a show at the start of the turn", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const card = state.hands.p2![0]!;
    const dropped = applyAction(state, { type: "drop", playerId: "p2", cardIds: [card] }).state;
    expect(() => applyAction(dropped, { type: "show", playerId: "p2" })).toThrow(
      /start of your turn/i,
    );
  });
});

describe("show scoring", () => {
  it("awards 0 to a valid show and hand totals to everyone else", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const result = applyAction(state, { type: "show", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.reason).toBe("show");
    expect(round.showerId).toBe("p2");
    expect(round.showValid).toBe(true);
    expect(round.totals).toEqual({ p1: 60, p2: 5 });
    expect(round.roundPoints).toEqual({ p1: 60, p2: 0 });
    expect(result.state.players.find((p) => p.id === "p1")?.score).toBe(60);
    expect(result.state.players.find((p) => p.id === "p2")?.score).toBe(0);
    expect(result.state.phase).toBe("round_end");
  });

  it("treats a tie for lowest as a valid show", () => {
    const state = setHands(createMatch("tie", THREE).state, {
      p1: TIE_LOW_A,
      p2: TIE_LOW_B,
      p3: HIGH,
    });
    const result = applyAction(state, { type: "show", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.totals).toEqual({ p1: 10, p2: 10, p3: 60 });
    expect(round.showValid).toBe(true);
    expect(round.roundPoints).toEqual({ p1: 0, p2: 0, p3: 60 });
  });

  it("penalises a wrong show with the highest hand total", () => {
    const state = setHands(createMatch("wrong", THREE).state, {
      p1: LOW,
      p2: SHOW_SEVEN,
      p3: HIGH,
    });
    const result = applyAction(state, { type: "show", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.totals).toEqual({ p1: 5, p2: 7, p3: 60 });
    expect(round.showValid).toBe(false);
    expect(round.roundPoints).toEqual({ p1: 0, p2: 60, p3: 60 });
  });

  it("scores the turn limit with ties for lowest at zero and no penalty", () => {
    const state = setHands(twoPlayerMatch({ turnLimitPerPlayer: 1 }), {
      p1: LOW,
      p2: ["d0-S-K", "d0-H-K", "d0-D-K", "d1-S-5"],
    });
    const first = applyAction(state, {
      type: "drop",
      playerId: "p2",
      cardIds: ["d0-S-K", "d0-H-K", "d0-D-K"],
    }).state;
    expect(first.phase).toBe("playing");
    const second = applyAction(first, { type: "drop", playerId: "p1", cardIds: LOW });
    expect(second.state.phase).toBe("round_end");
    expect(second.state.phase).toBe("round_end");
    const round = second.state.roundResult!;
    expect(round.reason).toBe("turn_limit");
    expect(round.showValid).toBeNull();
    expect(round.totals).toEqual({ p1: 0, p2: 5 });
    expect(round.roundPoints).toEqual({ p1: 0, p2: 5 });
  });
});

describe("elimination and match end", () => {
  it("eliminates players at the target and crowns the last player under it", () => {
    const state = setHands(twoPlayerMatch({ targetScore: 50 }), { p1: HIGH, p2: LOW });
    const result = applyAction(state, { type: "show", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.roundPoints).toEqual({ p1: 60, p2: 0 });
    expect(round.eliminated).toEqual(["p1"]);
    expect(round.winnerId).toBe("p2");
    expect(result.state.phase).toBe("match_end");
    expect(result.state.winnerId).toBe("p2");
    expect(result.events.some((event) => event.type === "match_ended")).toBe(true);
  });

  it("keeps eliminated players seated but inactive", () => {
    // Seat 1 (p2) acts first, so it is the one who shows.
    const state = setHands(createMatch("elim", THREE, { targetScore: 10 }).state, {
      p1: HIGH,
      p2: LOW,
      p3: MID,
    });
    const result = applyAction(state, { type: "show", playerId: "p2" });
    const p1 = playerById(result.state, "p1")!;
    expect(p1.eliminated).toBe(true);
    expect(p1.seat).toBe(0);
    expect(result.state.roundResult?.eliminated).toContain("p1");
  });

  it("rotates the dealer and first turn between rounds", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const ended = applyAction(state, { type: "show", playerId: "p2" }).state;
    expect(ended.phase).toBe("round_end");
    const next = beginNextRound(ended);
    expect(next.state.phase).toBe("playing");
    expect(next.state.round).toBe(2);
    expect(next.state.dealerSeat).toBe(1);
    expect(next.state.turnSeat).toBe(0);
    expect(next.state.turnStage).toBe("drop");
    expect(Object.values(next.state.hands).every((hand) => hand.length === 13)).toBe(true);
  });

  it("refuses to deal the next round before the current one ends", () => {
    expect(() => beginNextRound(twoPlayerMatch())).toThrow(/not between rounds/i);
  });
});

describe("automatic turns", () => {
  it("completes a whole turn atomically", () => {
    const state = twoPlayerMatch();
    const result = autoTurn(state, "p2");
    expect(result.state.actionCount).toBeGreaterThan(0);
    expect(result.state.turnSeat !== 1 || result.state.phase !== "playing").toBe(true);
    expect(result.state.pendingDrop).toEqual([]);
    expect(result.state.turnStage).toBe("drop");
  });

  it("shows when the hand is already at or below ten", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const result = autoTurn(state, "p2");
    expect(result.state.phase).not.toBe("playing");
    expect(result.state.roundResult?.reason).toBe("show");
  });

  it("drops a set of three before picking", () => {
    const state = twoPlayerMatch();
    state.hands.p2 = ["d0-S-9", "d0-H-9", "d1-D-9", "d0-S-K", "d1-H-Q"];
    const result = autoTurn(state, "p2");
    expect(result.events[0]).toMatchObject({
      type: "dropped",
      cardIds: ["d0-H-9", "d0-S-9", "d1-D-9"],
      pickRequired: false,
    });
    expect(result.state.turnSeat).toBe(0);
  });

  it("picks the cheap open card after dropping", () => {
    const state = twoPlayerMatch();
    state.discardPile = ["d0-S-2"];
    state.hands.p2 = [
      "d0-S-K",
      "d0-H-Q",
      "d0-D-J",
      "d0-C-10",
      "d1-S-9",
      "d1-H-8",
      "d1-D-7",
      "d1-C-6",
      "d0-S-5",
      "d0-H-4",
      "d0-D-3",
    ];
    const result = autoTurn(state, "p2");
    expect(result.events[0]).toMatchObject({ type: "dropped", pickRequired: true });
    expect(result.events[1]).toMatchObject({ type: "picked", source: "open", cardId: "d0-S-2" });
  });

  it("rejects auto play out of turn", () => {
    expect(() => autoTurn(twoPlayerMatch(), "p1")).toThrow(/not this player's turn/i);
  });
});

describe("replay", () => {
  it("reproduces a full match byte for byte from seed and actions", () => {
    const seed = "replay-seed";
    const players: PlayerInit[] = [
      { id: "p1", name: "Ada" },
      { id: "p2", name: "Blaise" },
      { id: "p3", name: "Curie" },
      { id: "p4", name: "Dee" },
    ];
    const steps: ReplayStep[] = [];
    let state = createMatch(seed, players, { targetScore: 60 }).state;

    for (let i = 0; i < 5_000; i++) {
      if (state.phase === "match_end") break;
      if (state.phase === "round_end") {
        steps.push({ type: "next_round" });
        state = beginNextRound(state).state;
        continue;
      }
      const current = turnPlayer(state)!;
      steps.push({ type: "auto", playerId: current.id });
      state = autoTurn(state, current.id).state;
    }

    expect(state.phase).toBe("match_end");
    const replayed = replay(seed, players, steps, { targetScore: 60 });
    expect(replayed).toEqual(state);
  });
});
