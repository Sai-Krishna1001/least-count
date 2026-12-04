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

// Totals: low = 8, high = 50, mid = 15.
const LOW = ["d0-S-A", "d1-H-A", "d0-D-2", "d0-C-2", "d1-S-2"];
const HIGH = ["d0-S-K", "d0-H-Q", "d0-D-J", "d0-C-10", "d1-S-10"];
const MID = ["d0-S-5", "d0-H-4", "d0-D-3", "d0-C-2", "d1-S-A"];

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
  it("deals five cards to each player and flips one discard", () => {
    const state = twoPlayerMatch();
    expect(state.phase).toBe("playing");
    expect(state.round).toBe(1);
    expect(state.players).toHaveLength(2);
    expect(Object.values(state.hands).every((hand) => hand.length === 5)).toBe(true);
    expect(state.discardPile).toHaveLength(1);
    expect(state.drawPile).toHaveLength(108 - 11);
  });

  it("uses every card exactly once at the deal", () => {
    const state = twoPlayerMatch();
    const all = [...Object.values(state.hands).flat(), ...state.drawPile, ...state.discardPile];
    expect(all).toHaveLength(108);
    expect(new Set(all).size).toBe(108);
  });

  it("gives the first turn to the seat after the dealer", () => {
    const state = twoPlayerMatch();
    expect(state.dealerSeat).toBe(0);
    expect(state.turnSeat).toBe(1);
    expect(turnPlayer(state)?.id).toBe("p2");
    expect(state.turnStage).toBe("draw");
  });

  it("rejects invalid player counts and duplicate ids", () => {
    expect(() => createMatch("s", [TWO[0]!])).toThrow(/between 2 and 6/);
    expect(() => createMatch("s", [...TWO, ...TWO, ...TWO, ...TWO])).toThrow(/between 2 and 6/);
    expect(() => createMatch("s", [TWO[0]!, TWO[0]!])).toThrow(/unique/);
  });

  it("rejects invalid configuration", () => {
    expect(() => twoPlayerMatch({ handSize: 0 })).toThrow(/handSize/);
    expect(() => twoPlayerMatch({ eliminationThreshold: 0 })).toThrow(/eliminationThreshold/);
    expect(() => twoPlayerMatch({ turnLimitPerPlayer: 0 })).toThrow(/turnLimitPerPlayer/);
    expect(() => twoPlayerMatch({ callerPenalty: -1 })).toThrow(/callerPenalty/);
  });
});

describe("turn rules", () => {
  it("requires drawing before discarding", () => {
    const state = twoPlayerMatch();
    const card = state.hands.p2![0]!;
    expect(() => applyAction(state, { type: "discard", playerId: "p2", cardId: card })).toThrow(
      /draw before discarding/,
    );
  });

  it("rejects acting out of turn", () => {
    const state = twoPlayerMatch();
    expect(() => applyAction(state, { type: "draw", playerId: "p1", source: "deck" })).toThrow(
      /not this player's turn/i,
    );
  });

  it("rejects a second draw", () => {
    const state = twoPlayerMatch();
    const drawn = applyAction(state, { type: "draw", playerId: "p2", source: "deck" }).state;
    expect(() => applyAction(drawn, { type: "draw", playerId: "p2", source: "deck" })).toThrow(
      /already drawn/i,
    );
  });

  it("draws and discards, returning the hand to five and passing the turn", () => {
    const state = twoPlayerMatch();
    const firstHand = state.hands.p2![0]!;
    const drawn = applyAction(state, { type: "draw", playerId: "p2", source: "deck" });
    expect(drawn.state.hands.p2).toHaveLength(6);
    expect(drawn.events.at(-1)).toMatchObject({ type: "drew", playerId: "p2", source: "deck" });

    const discarded = applyAction(drawn.state, {
      type: "discard",
      playerId: "p2",
      cardId: firstHand,
    });
    expect(discarded.state.hands.p2).toHaveLength(5);
    expect(discarded.state.discardPile.at(-1)).toBe(firstHand);
    expect(discarded.state.turnSeat).toBe(0);
    expect(discarded.events.some((event) => event.type === "turn_started")).toBe(true);
  });

  it("rejects discarding a card not in hand", () => {
    const state = twoPlayerMatch();
    const notHeld = state.drawPile[0]!;
    const drawn = applyAction(state, { type: "draw", playerId: "p2", source: "deck" }).state;
    expect(() => applyAction(drawn, { type: "discard", playerId: "p2", cardId: notHeld })).toThrow(
      /not in your hand/,
    );
  });

  it("draws the visible discard card", () => {
    const state = twoPlayerMatch();
    const top = state.discardPile.at(-1)!;
    const result = applyAction(state, { type: "draw", playerId: "p2", source: "discard" });
    expect(result.state.hands.p2).toContain(top);
    expect(result.events[0]).toMatchObject({ type: "drew", source: "discard", cardId: top });
  });

  it("reshuffles the discard pile when the draw pile is empty", () => {
    const state = twoPlayerMatch();
    state.hands.p2 = ["d0-S-A", "d1-H-A", "d0-D-2", "d0-C-2", "d1-S-2"];
    state.discardPile = ["d1-H-7", "d1-D-9"];
    state.drawPile = [];
    const result = applyAction(state, { type: "draw", playerId: "p2", source: "deck" });
    expect(result.state.hands.p2).toContain("d1-H-7");
    expect(result.state.discardPile).toEqual(["d1-D-9"]);
    expect(result.state.drawPile).toHaveLength(0);
  });
});

describe("calling and scoring", () => {
  it("awards 0 to a successful caller and hand totals to everyone else", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const result = applyAction(state, { type: "call", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.callSucceeded).toBe(true);
    expect(round.totals).toEqual({ p1: 50, p2: 8 });
    expect(round.roundPoints).toEqual({ p1: 50, p2: 0 });
    expect(result.state.players.find((p) => p.id === "p1")?.score).toBe(50);
    expect(result.state.players.find((p) => p.id === "p2")?.score).toBe(0);
    expect(result.state.phase).toBe("round_end");
  });

  it("penalises a failed caller and zeroes the lowest opponent", () => {
    const state = setHands(twoPlayerMatch(), { p1: LOW, p2: MID });
    const result = applyAction(state, { type: "call", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.callSucceeded).toBe(false);
    expect(round.roundPoints).toEqual({ p1: 0, p2: 35 });
  });

  it("treats a tie for lowest as a failed call", () => {
    // 6 + 4 + 3 + 1 + 1 = 15, same total as MID.
    const tieHand = ["d0-S-6", "d0-H-4", "d0-D-3", "d0-C-A", "d1-S-A"];
    const state = setHands(twoPlayerMatch(), { p1: MID, p2: tieHand });
    const result = applyAction(state, { type: "call", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.totals).toEqual({ p1: 15, p2: 15 });
    expect(round.callSucceeded).toBe(false);
    expect(round.roundPoints).toEqual({ p1: 0, p2: 35 });
  });

  it("only permits a call at the start of the turn", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const drawn = applyAction(state, { type: "draw", playerId: "p2", source: "deck" }).state;
    expect(() => applyAction(drawn, { type: "call", playerId: "p2" })).toThrow(
      /call before drawing/i,
    );
  });

  it("scores the turn limit with ties for lowest at zero", () => {
    const state = setHands(twoPlayerMatch({ turnLimitPerPlayer: 1 }), {
      p1: HIGH,
      p2: LOW,
    });
    const first = applyAction(state, { type: "draw", playerId: "p2", source: "deck" }).state;
    const second = applyAction(first, {
      type: "discard",
      playerId: "p2",
      cardId: first.hands.p2![0]!,
    }).state;
    expect(second.phase).toBe("playing");
    const third = applyAction(second, { type: "draw", playerId: "p1", source: "deck" }).state;
    const fourth = applyAction(third, {
      type: "discard",
      playerId: "p1",
      cardId: third.hands.p1![0]!,
    });
    expect(fourth.state.phase).toBe("round_end");
    const round = fourth.state.roundResult!;
    expect(round.reason).toBe("turn_limit");
    const lowest = Math.min(...Object.values(round.totals));
    for (const [id, total] of Object.entries(round.totals)) {
      expect(round.roundPoints[id]).toBe(total === lowest ? 0 : total);
    }
  });
});

describe("elimination and match end", () => {
  it("eliminates players at the threshold and crowns the last survivor", () => {
    const state = setHands(twoPlayerMatch({ eliminationThreshold: 30 }), {
      p1: MID,
      p2: HIGH,
    });
    const result = applyAction(state, { type: "call", playerId: "p2" });
    const round = result.state.roundResult!;
    expect(round.roundPoints).toEqual({ p1: 0, p2: 70 });
    expect(round.eliminated).toEqual(["p2"]);
    expect(round.winnerId).toBe("p1");
    expect(result.state.phase).toBe("match_end");
    expect(result.state.winnerId).toBe("p1");
    expect(result.events.some((event) => event.type === "match_ended")).toBe(true);
  });

  it("keeps eliminated players seated but inactive", () => {
    const state = setHands(createMatch("elim", THREE, { eliminationThreshold: 10 }).state, {
      p1: LOW,
      p2: HIGH,
      p3: MID,
    });
    const result = applyAction(state, { type: "call", playerId: "p2" });
    const p2 = playerById(result.state, "p2")!;
    expect(p2.eliminated).toBe(true);
    expect(p2.seat).toBe(1);
    expect(result.state.roundResult?.eliminated).toContain("p2");
  });

  it("rotates the dealer and first turn between rounds", () => {
    const state = setHands(twoPlayerMatch(), { p1: LOW, p2: HIGH });
    const ended = applyAction(state, { type: "call", playerId: "p2" }).state;
    expect(ended.phase).toBe("round_end");
    const next = beginNextRound(ended);
    expect(next.state.phase).toBe("playing");
    expect(next.state.round).toBe(2);
    expect(next.state.dealerSeat).toBe(1);
    expect(next.state.turnSeat).toBe(0);
    expect(next.state.turnStage).toBe("draw");
    expect(Object.values(next.state.hands).every((hand) => hand.length === 5)).toBe(true);
  });

  it("refuses to deal the next round before the current one ends", () => {
    expect(() => beginNextRound(twoPlayerMatch())).toThrow(/not between rounds/i);
  });
});

describe("automatic turns", () => {
  it("completes a whole turn atomically", () => {
    const state = twoPlayerMatch();
    const handBefore = state.hands.p2!.length;
    const result = autoTurn(state, "p2");
    expect(result.state.hands.p2).toHaveLength(handBefore);
    expect(result.state.turnSeat).toBe(0);
    expect(
      result.events.some((event) => event.type === "drew") ||
        result.events.some((event) => event.type === "called"),
    ).toBe(true);
  });

  it("calls when the hand is already low", () => {
    const state = setHands(twoPlayerMatch(), { p1: HIGH, p2: LOW });
    const result = autoTurn(state, "p2");
    expect(result.state.phase).not.toBe("playing");
    expect(result.state.roundResult?.reason).toBe("call");
  });

  it("draws from the discard pile when it is cheaper than the worst card", () => {
    const state = twoPlayerMatch();
    state.hands.p2 = ["d0-S-K", "d0-H-K", "d0-D-K", "d0-C-K", "d1-S-K"];
    state.discardPile = ["d1-H-A"];
    const result = autoTurn(state, "p2");
    expect(result.events[0]).toMatchObject({ type: "drew", source: "discard" });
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
    let state = createMatch(seed, players).state;

    for (let i = 0; i < 500; i++) {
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
    const replayed = replay(seed, players, steps);
    expect(replayed).toEqual(state);
  });
});
