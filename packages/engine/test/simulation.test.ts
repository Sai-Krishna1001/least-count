import { describe, expect, it } from "vitest";
import {
  activePlayers,
  autoTurn,
  beginNextRound,
  createMatch,
  handTotal,
  turnPlayer,
  type GameState,
  type PlayerInit,
} from "../src/index.js";

interface GameStats {
  rounds: number;
  turns: number;
  playerCount: number;
  winners: Map<string, number>;
}

const GAMES = 10_000;
const MAX_TURNS = 20_000;

function playerList(count: number, game: number): PlayerInit[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1} of game ${game}`,
  }));
}

function assertCardConservation(state: GameState): void {
  const all = [...Object.values(state.hands).flat(), ...state.drawPile, ...state.discardPile];
  if (all.length !== 108) {
    throw new Error(`card count ${all.length} in round ${state.round}`);
  }
  if (new Set(all).size !== 108) {
    throw new Error(`duplicate cards in round ${state.round}`);
  }
}

function assertScoring(state: GameState): void {
  const result = state.roundResult;
  if (!result) return;
  const totals: Record<string, number> = {};
  for (const [id, hand] of Object.entries(result.hands)) {
    totals[id] = handTotal(hand);
    if (totals[id] !== result.totals[id]) {
      throw new Error(`total mismatch for ${id} in round ${state.round}`);
    }
  }

  const ids = Object.keys(result.hands);
  const points: Record<string, number> = {};
  if (result.reason === "call" && result.callerId) {
    const caller = result.callerId;
    const callerTotal = totals[caller]!;
    const others = ids.filter((id) => id !== caller);
    const succeeded = others.every((id) => callerTotal < totals[id]!);
    if (succeeded !== result.callSucceeded) {
      throw new Error(`call outcome mismatch in round ${state.round}`);
    }
    if (succeeded) {
      for (const id of ids) points[id] = id === caller ? 0 : totals[id]!;
    } else {
      const lowest = Math.min(...others.map((id) => totals[id]!));
      for (const id of ids) {
        points[id] =
          id === caller
            ? callerTotal + state.config.callerPenalty
            : totals[id] === lowest
              ? 0
              : totals[id]!;
      }
    }
  } else {
    const lowest = Math.min(...ids.map((id) => totals[id]!));
    for (const id of ids) points[id] = totals[id] === lowest ? 0 : totals[id]!;
  }

  for (const id of ids) {
    if (points[id] !== result.roundPoints[id]) {
      throw new Error(`round points mismatch for ${id} in round ${state.round}`);
    }
  }
}

function assertState(state: GameState): void {
  assertCardConservation(state);

  if (state.phase === "playing") {
    const active = activePlayers(state);
    if (active.length < 1) throw new Error("playing with no active players");
    const current = turnPlayer(state);
    if (!current) throw new Error("playing with no current player");
    if (state.turnSeat !== current.seat) throw new Error("turn seat mismatch");
    if (state.turnStage === "draw") {
      for (const player of active) {
        const hand = state.hands[player.id] ?? [];
        if (hand.length !== state.config.handSize) {
          throw new Error(`hand size ${hand.length} for ${player.id}`);
        }
      }
    } else {
      const hand = state.hands[current.id] ?? [];
      if (hand.length !== state.config.handSize + 1) {
        throw new Error(`discard-stage hand size ${hand.length} for ${current.id}`);
      }
    }
    if (state.turnLimit !== active.length * state.config.turnLimitPerPlayer) {
      throw new Error("turn limit mismatch");
    }
  }

  if (state.phase === "round_end" || state.phase === "match_end") {
    assertScoring(state);
    for (const player of state.players) {
      if (player.score < 0) throw new Error("negative score");
      if (player.score >= state.config.eliminationThreshold && !player.eliminated) {
        throw new Error(`player ${player.id} over threshold but not eliminated`);
      }
    }
  }

  if (state.phase === "match_end") {
    if (!state.winnerId) throw new Error("match ended without a winner");
    const winner = state.players.find((player) => player.id === state.winnerId);
    if (!winner) throw new Error("winner is not a player");
  }
}

function playGame(game: number): GameStats {
  const playerCount = 2 + (game % 5);
  const players = playerList(playerCount, game);
  const seed = `simulation-${game}`;
  let state = createMatch(seed, players, { eliminationThreshold: 60 }).state;
  let turns = 0;
  let rounds = 0;

  for (let guard = 0; guard < MAX_TURNS; guard++) {
    assertState(state);

    if (state.phase === "match_end") {
      return {
        rounds: Math.max(rounds, state.round),
        turns,
        playerCount,
        winners: new Map([[state.winnerId!, 1]]),
      };
    }

    if (state.phase === "round_end") {
      if (state.roundResult) rounds = Math.max(rounds, state.round);
      state = beginNextRound(state).state;
      continue;
    }

    const current = turnPlayer(state);
    if (!current) throw new Error("no current player");
    state = autoTurn(state, current.id).state;
    turns++;
  }

  throw new Error(`game ${game} did not finish within ${MAX_TURNS} turns`);
}

describe("10,000-game simulation", () => {
  it("passes every invariant and always terminates", { timeout: 300_000 }, () => {
    const winners = new Map<string, number>();
    let totalRounds = 0;
    let totalTurns = 0;
    let games = 0;

    for (let game = 0; game < GAMES; game++) {
      const stats = playGame(game);
      games++;
      totalRounds += stats.rounds;
      totalTurns += stats.turns;
      for (const [id, count] of stats.winners) {
        winners.set(id, (winners.get(id) ?? 0) + count);
      }
    }

    expect(games).toBe(GAMES);
    expect(totalTurns).toBeGreaterThan(0);
    expect(totalRounds / games).toBeGreaterThan(1);
    expect(winners.size).toBeGreaterThan(0);

    // Every game must have exactly one recorded winner.
    const winnerTotal = [...winners.values()].reduce((a, b) => a + b, 0);
    expect(winnerTotal).toBe(GAMES);

    console.log(
      `simulation: ${games} games, ${(totalTurns / games).toFixed(1)} turns/game, ` +
        `${(totalRounds / games).toFixed(2)} rounds/game`,
    );
  });
});
