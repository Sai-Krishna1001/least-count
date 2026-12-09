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
const MAX_TURNS = 30_000;

function playerList(count: number, game: number): PlayerInit[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1} of game ${game}`,
  }));
}

function assertCardConservation(state: GameState): void {
  const all = [
    ...Object.values(state.hands).flat(),
    ...state.drawPile,
    ...state.discardPile,
    ...state.pendingDrop,
  ];
  if (all.length !== 106) {
    throw new Error(`card count ${all.length} in round ${state.round}`);
  }
  if (new Set(all).size !== 106) {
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
  const lowest = Math.min(...ids.map((id) => totals[id]!));
  const highest = Math.max(...ids.map((id) => totals[id]!));
  const points: Record<string, number> = {};

  if (result.reason === "show") {
    if (!result.showerId) throw new Error(`show without a shower in round ${state.round}`);
    const showerTotal = totals[result.showerId]!;
    if (showerTotal > 10) throw new Error(`illegal show total ${showerTotal}`);
    const valid = ids.every((id) => id === result.showerId || showerTotal <= totals[id]!);
    if (valid !== result.showValid) {
      throw new Error(`show outcome mismatch in round ${state.round}`);
    }
    for (const id of ids) {
      if (id === result.showerId) {
        points[id] = valid ? (showerTotal === lowest ? 0 : showerTotal) : highest;
      } else {
        points[id] = totals[id] === lowest ? 0 : totals[id]!;
      }
    }
  } else {
    if (result.showValid !== null || result.showerId !== null) {
      throw new Error(`turn-limit round reported a show in round ${state.round}`);
    }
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
    if (active.length < 2) throw new Error("playing with fewer than two active players");
    const current = turnPlayer(state);
    if (!current) throw new Error("playing with no current player");
    if (state.turnSeat !== current.seat) throw new Error("turn seat mismatch");
    if (state.turnLimit !== active.length * state.config.turnLimitPerPlayer) {
      throw new Error("turn limit mismatch");
    }
    for (const player of active) {
      const hand = state.hands[player.id] ?? [];
      if (hand.length > state.config.handSize) {
        throw new Error(`hand too large (${hand.length}) for ${player.id}`);
      }
      if (player.id === current.id && state.turnStage === "pick") {
        if (state.pendingDrop.length < 1 || state.pendingDrop.length > 2) {
          throw new Error(`pick stage without a one- or two-card drop for ${player.id}`);
        }
        if (hand.length !== state.config.handSize - state.pendingDrop.length) {
          throw new Error(`pick-stage hand size mismatch for ${player.id}`);
        }
      } else if (player.id === current.id && state.pendingDrop.length !== 0) {
        throw new Error(`pending drop outside the pick stage for ${player.id}`);
      }
    }
  }

  if (state.phase === "round_end" || state.phase === "match_end") {
    assertScoring(state);
    for (const player of state.players) {
      if (player.score < 0) throw new Error("negative score");
      if (player.score >= state.config.targetScore && !player.eliminated) {
        throw new Error(`player ${player.id} over target but not eliminated`);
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
  let state = createMatch(seed, players, { targetScore: 100 }).state;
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
  it("passes every invariant and always terminates", { timeout: 600_000 }, () => {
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
