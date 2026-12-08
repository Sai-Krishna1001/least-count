import {
  CARDS,
  HAND_SIZE,
  SHOW_MAX_TOTAL,
  cardPoints,
  cardRank,
  cardsOfRank,
  droppableRanks,
  getCard,
  handTotal,
  isCardId,
  rankGroups,
  type Rank,
} from "./cards.js";
import { seedToState, shuffle } from "./rng.js";
import {
  RuleError,
  type DrawSource,
  type EngineResult,
  type GameAction,
  type GameConfig,
  type GameEvent,
  type GameOptions,
  type GameState,
  type PlayerInit,
  type PlayerState,
  type ReplayStep,
  type RoundEndReason,
  type RoundResult,
} from "./types.js";

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;
const DEFAULT_HAND_SIZE = HAND_SIZE;
const DEFAULT_TARGET_SCORE = 100;
const DEFAULT_TURN_LIMIT_PER_PLAYER = 20;

function cloneRoundResult(result: RoundResult): RoundResult {
  return {
    ...result,
    hands: Object.fromEntries(Object.entries(result.hands).map(([id, hand]) => [id, [...hand]])),
    totals: { ...result.totals },
    roundPoints: { ...result.roundPoints },
    scoresAfter: { ...result.scoresAfter },
    eliminated: [...result.eliminated],
  };
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map((player) => ({ ...player })),
    hands: Object.fromEntries(Object.entries(state.hands).map(([id, hand]) => [id, [...hand]])),
    drawPile: [...state.drawPile],
    discardPile: [...state.discardPile],
    roundResult: state.roundResult ? cloneRoundResult(state.roundResult) : null,
  };
}

export function activePlayers(state: GameState): PlayerState[] {
  return state.players.filter((player) => !player.eliminated);
}

export function playerById(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((player) => player.id === playerId);
}

export function playerAtSeat(state: GameState, seat: number): PlayerState | undefined {
  return state.players.find((player) => player.seat === seat);
}

export function turnPlayer(state: GameState): PlayerState | undefined {
  return state.players.find((player) => player.seat === state.turnSeat && !player.eliminated);
}

export function nextActiveSeat(state: GameState, fromSeat: number): number {
  const seats = activePlayers(state)
    .map((player) => player.seat)
    .sort((a, b) => a - b);
  if (seats.length === 0) {
    throw new RuleError("NO_ACTIVE_PLAYERS", "No active players remain");
  }
  for (const seat of seats) {
    if (seat > fromSeat) return seat;
  }
  return seats[0]!;
}

/** The face-up card at the top of the discard pile, or null when it is empty. */
export function openCard(state: GameState): string | null {
  return state.discardPile[state.discardPile.length - 1] ?? null;
}

export function openRank(state: GameState): Rank | null {
  const card = openCard(state);
  return card ? cardRank(card) : null;
}

function normaliseConfig(options: GameOptions): GameConfig {
  const handSize = options.handSize ?? DEFAULT_HAND_SIZE;
  const targetScore = options.targetScore ?? DEFAULT_TARGET_SCORE;
  const turnLimitPerPlayer = options.turnLimitPerPlayer ?? DEFAULT_TURN_LIMIT_PER_PLAYER;

  if (!Number.isInteger(handSize) || handSize < 1 || handSize > 20) {
    throw new RuleError("INVALID_CONFIG", "handSize must be an integer between 1 and 20");
  }
  if (!Number.isInteger(targetScore) || targetScore < 1) {
    throw new RuleError("INVALID_CONFIG", "targetScore must be a positive integer");
  }
  if (!Number.isInteger(turnLimitPerPlayer) || turnLimitPerPlayer < 1) {
    throw new RuleError("INVALID_CONFIG", "turnLimitPerPlayer must be a positive integer");
  }

  return {
    rulesVersion: 2,
    handSize,
    targetScore,
    turnLimitPerPlayer,
  };
}

function validatePlayers(players: readonly PlayerInit[]): void {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new RuleError(
      "INVALID_CONFIG",
      `Least Count requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} players`,
    );
  }
  const ids = new Set<string>();
  for (const player of players) {
    if (!player.id || ids.has(player.id)) {
      throw new RuleError("INVALID_CONFIG", "Player ids must be non-empty and unique");
    }
    if (!player.name.trim()) {
      throw new RuleError("INVALID_CONFIG", "Player names must be non-empty");
    }
    ids.add(player.id);
  }
}

function dealRound(state: GameState, round: number, dealerSeat: number): GameEvent[] {
  const active = activePlayers(state);
  if (active.length < MIN_PLAYERS) {
    throw new RuleError("NO_ACTIVE_PLAYERS", "At least two active players are required");
  }
  // One open card plus one joker reserved for the top of the closed deck.
  const needed = active.length * state.config.handSize + 2;
  if (needed > CARDS.length) {
    throw new RuleError("INVALID_CONFIG", "Not enough cards to deal this configuration");
  }

  const shuffled = shuffle(
    CARDS.map((card) => card.id),
    state.rngState,
  );
  state.rngState = shuffled.state;
  const deck = shuffled.items;

  const jokerIndex = deck.findIndex((id) => getCard(id).joker);
  if (jokerIndex < 0) {
    throw new RuleError("INVALID_CONFIG", "The deck must contain a joker to place on top");
  }
  const [topJoker] = deck.splice(jokerIndex, 1);
  if (!topJoker) throw new RuleError("INVALID_CONFIG", "Could not reserve the top joker");

  const hands: Record<string, string[]> = {};
  for (const player of state.players) hands[player.id] = [];

  for (const player of active) {
    const hand: string[] = [];
    for (let i = 0; i < state.config.handSize; i++) {
      const card = deck.pop();
      if (!card) throw new RuleError("INVALID_CONFIG", "Deck exhausted while dealing");
      hand.push(card);
    }
    hands[player.id] = hand;
  }

  const open = deck.pop();
  if (!open) throw new RuleError("INVALID_CONFIG", "Deck exhausted before the open card");

  state.round = round;
  state.phase = "playing";
  state.dealerSeat = dealerSeat;
  state.turnSeat = nextActiveSeat(state, dealerSeat);
  state.turnStage = "act";
  state.turnsTaken = 0;
  state.turnLimit = active.length * state.config.turnLimitPerPlayer;
  state.hands = hands;
  state.drawPile = deck;
  state.drawPile.push(topJoker);
  state.discardPile = [open];
  state.jokerOnTop = true;
  state.drewFrom = null;
  state.showerId = null;
  state.roundResult = null;
  state.winnerId = null;
  state.actionCount = 0;

  const dealer = playerAtSeat(state, dealerSeat);
  const first = turnPlayer(state);
  const events: GameEvent[] = [];
  if (dealer && first) {
    events.push({
      type: "round_started",
      round,
      dealerId: dealer.id,
      turnPlayerId: first.id,
      activePlayerIds: active.map((player) => player.id),
      jokerOnTop: true,
    });
    events.push({ type: "turn_started", playerId: first.id });
  }
  return events;
}

export function createMatch(
  seed: string,
  players: readonly PlayerInit[],
  options: GameOptions = {},
): EngineResult {
  if (!seed) throw new RuleError("INVALID_CONFIG", "A seed is required");
  validatePlayers(players);

  const state: GameState = {
    config: normaliseConfig(options),
    seed,
    rngState: seedToState(seed),
    round: 0,
    phase: "playing",
    dealerSeat: 0,
    turnSeat: 0,
    turnStage: "act",
    turnsTaken: 0,
    turnLimit: 0,
    drawPile: [],
    discardPile: [],
    jokerOnTop: false,
    hands: {},
    drewFrom: null,
    showerId: null,
    roundResult: null,
    winnerId: null,
    players: players.map((player, seat) => ({
      id: player.id,
      name: player.name.trim(),
      seat,
      score: 0,
      eliminated: false,
    })),
    actionCount: 0,
  };

  const events = dealRound(state, 1, 0);
  return { state, events };
}

function requireTurn(state: GameState, playerId: string): PlayerState {
  const player = playerById(state, playerId);
  if (!player) throw new RuleError("INVALID_PLAYER", "Unknown player");
  if (player.eliminated) throw new RuleError("INVALID_PLAYER", "Eliminated players cannot act");
  if (state.phase !== "playing") throw new RuleError("INVALID_PHASE", "The round is not in play");
  if (player.seat !== state.turnSeat) {
    throw new RuleError("NOT_YOUR_TURN", "It is not this player's turn");
  }
  return player;
}

function requireStartOfTurn(state: GameState): void {
  if (state.turnStage !== "act") {
    throw new RuleError("WRONG_STAGE", "That action is only available before you draw");
  }
}

function ensureDrawPile(state: GameState): void {
  if (state.drawPile.length > 0) return;
  if (state.discardPile.length <= 1) {
    throw new RuleError("DRAW_PILE_EMPTY", "The draw pile and discard pile are exhausted");
  }
  const top = state.discardPile[state.discardPile.length - 1]!;
  const rest = state.discardPile.slice(0, -1);
  const shuffled = shuffle(rest, state.rngState);
  state.rngState = shuffled.state;
  state.drawPile = shuffled.items;
  state.discardPile = [top];
  state.jokerOnTop = false;
}

function chooseWinnerAmongEliminated(
  active: readonly PlayerState[],
  totals: Record<string, number>,
  roundPoints: Record<string, number>,
): string {
  const sorted = [...active].sort((a, b) => {
    return (
      a.score - b.score ||
      (roundPoints[a.id] ?? 0) - (roundPoints[b.id] ?? 0) ||
      (totals[a.id] ?? 0) - (totals[b.id] ?? 0) ||
      a.seat - b.seat
    );
  });
  return sorted[0]!.id;
}

function endRound(
  state: GameState,
  reason: RoundEndReason,
  showerId: string | null,
  events: GameEvent[],
): void {
  const active = activePlayers(state);
  const hands: Record<string, string[]> = {};
  const totals: Record<string, number> = {};
  for (const player of active) {
    const hand = [...(state.hands[player.id] ?? [])];
    hands[player.id] = hand;
    totals[player.id] = handTotal(hand);
  }

  const roundPoints: Record<string, number> = {};
  let showValid: boolean | null = null;
  const lowest = Math.min(...active.map((player) => totals[player.id]!));

  if (reason === "show" && showerId) {
    const showerTotal = totals[showerId];
    if (showerTotal === undefined) {
      throw new RuleError("INVALID_PLAYER", "The shower is not an active player");
    }
    showValid = active.every(
      (player) => player.id === showerId || showerTotal <= totals[player.id]!,
    );

    if (showValid) {
      for (const player of active) {
        roundPoints[player.id] = totals[player.id] === lowest ? 0 : totals[player.id]!;
      }
    } else {
      const highest = Math.max(...active.map((player) => totals[player.id]!));
      for (const player of active) {
        roundPoints[player.id] =
          player.id === showerId ? highest : totals[player.id] === lowest ? 0 : totals[player.id]!;
      }
    }
    events.push({ type: "shown", playerId: showerId, total: showerTotal, valid: showValid });
  } else {
    for (const player of active) {
      roundPoints[player.id] = totals[player.id] === lowest ? 0 : totals[player.id]!;
    }
  }

  for (const player of active) {
    player.score += roundPoints[player.id]!;
  }

  const scoresAfter: Record<string, number> = {};
  for (const player of state.players) scoresAfter[player.id] = player.score;

  const eliminated: string[] = [];
  for (const player of active) {
    if (player.score >= state.config.targetScore) {
      player.eliminated = true;
      eliminated.push(player.id);
    }
  }

  const remaining = activePlayers(state);
  let winnerId: string | null = null;
  if (remaining.length === 1) {
    winnerId = remaining[0]!.id;
  } else if (remaining.length === 0) {
    winnerId = chooseWinnerAmongEliminated(active, totals, roundPoints);
  }

  state.showerId = showerId;
  state.roundResult = {
    round: state.round,
    reason,
    showerId,
    showValid,
    hands,
    totals,
    roundPoints,
    scoresAfter,
    eliminated,
    winnerId,
  };
  state.winnerId = winnerId;
  state.phase = winnerId ? "match_end" : "round_end";
  state.turnStage = "act";
  state.drewFrom = null;

  events.push({
    type: "round_ended",
    round: state.round,
    reason,
    showerId,
    showValid,
    winnerId,
  });
  for (const playerId of eliminated) {
    events.push({ type: "player_eliminated", playerId });
  }
  if (winnerId) {
    events.push({ type: "match_ended", winnerId });
  }
}

/** Complete the current turn and pass play on, or end the round at the limit. */
function finishTurn(state: GameState, events: GameEvent[]): void {
  state.turnsTaken++;
  if (state.turnsTaken >= state.turnLimit) {
    endRound(state, "turn_limit", null, events);
    return;
  }
  state.turnSeat = nextActiveSeat(state, state.turnSeat);
  const next = turnPlayer(state);
  if (next) events.push({ type: "turn_started", playerId: next.id });
}

function removeCards(hand: string[], cardIds: readonly string[]): void {
  const removed = new Set(cardIds);
  for (let i = hand.length - 1; i >= 0; i--) {
    if (removed.has(hand[i]!)) hand.splice(i, 1);
  }
}

function applyActionMutable(state: GameState, action: GameAction): GameEvent[] {
  if (state.phase !== "playing") {
    throw new RuleError("INVALID_PHASE", "The round is not in play");
  }
  const events: GameEvent[] = [];

  switch (action.type) {
    case "draw": {
      const player = requireTurn(state, action.playerId);
      requireStartOfTurn(state);
      if (action.source !== "deck" && action.source !== "open") {
        throw new RuleError("INVALID_ACTION", "Unknown draw source");
      }

      let cardId: string;
      if (action.source === "open") {
        const card = openCard(state);
        if (!card) throw new RuleError("OPEN_CARD_EMPTY", "There is no open card to take");
        state.discardPile.pop();
        cardId = card;
      } else {
        ensureDrawPile(state);
        const card = state.drawPile.pop();
        if (!card) throw new RuleError("DRAW_PILE_EMPTY", "The draw pile is empty");
        if (state.jokerOnTop) state.jokerOnTop = false;
        cardId = card;
      }

      if (!state.hands[player.id]) state.hands[player.id] = [];
      state.hands[player.id]!.push(cardId);
      state.drewFrom = action.source;
      state.turnStage = "discard";
      state.actionCount++;
      events.push({
        type: "drew",
        playerId: player.id,
        source: action.source,
        cardId,
      });
      return events;
    }

    case "discard": {
      const player = requireTurn(state, action.playerId);
      if (state.turnStage !== "discard") {
        throw new RuleError("WRONG_STAGE", "You must draw or take the open card before discarding");
      }
      if (!isCardId(action.cardId)) {
        throw new RuleError("INVALID_ACTION", "Unknown card id");
      }
      const hand = state.hands[player.id];
      if (!hand) throw new RuleError("INVALID_PLAYER", "Player has no hand");
      const index = hand.indexOf(action.cardId);
      if (index < 0) {
        throw new RuleError("CARD_NOT_IN_HAND", "That card is not in your hand");
      }
      hand.splice(index, 1);
      state.discardPile.push(action.cardId);
      state.drewFrom = null;
      state.turnStage = "act";
      state.actionCount++;
      events.push({ type: "discarded", playerId: player.id, cardId: action.cardId });
      finishTurn(state, events);
      return events;
    }

    case "drop_open": {
      const player = requireTurn(state, action.playerId);
      requireStartOfTurn(state);
      const rank = openRank(state);
      if (!rank) {
        throw new RuleError("NO_MATCHING_CARDS", "The open card has no rank to match");
      }
      const hand = state.hands[player.id] ?? [];
      const matches = [...cardsOfRank(hand, rank)].sort();
      if (matches.length === 0) {
        throw new RuleError("NO_MATCHING_CARDS", `You hold no ${rank}s to drop`);
      }
      removeCards(hand, matches);
      state.discardPile.push(...matches);
      state.actionCount++;
      events.push({ type: "dropped_open", playerId: player.id, rank, cardIds: matches });
      finishTurn(state, events);
      return events;
    }

    case "drop_set": {
      const player = requireTurn(state, action.playerId);
      requireStartOfTurn(state);
      const hand = state.hands[player.id] ?? [];
      if (!droppableRanks(hand, 3).includes(action.rank)) {
        throw new RuleError(
          "SET_TOO_SMALL",
          `You need at least three ${action.rank}s to drop that set`,
        );
      }
      const matches = [...cardsOfRank(hand, action.rank)].sort();
      removeCards(hand, matches);
      state.discardPile.push(...matches);
      state.actionCount++;
      events.push({
        type: "dropped_set",
        playerId: player.id,
        rank: action.rank,
        cardIds: matches,
      });
      finishTurn(state, events);
      return events;
    }

    case "show": {
      const player = requireTurn(state, action.playerId);
      requireStartOfTurn(state);
      const total = handTotal(state.hands[player.id] ?? []);
      if (total > SHOW_MAX_TOTAL) {
        throw new RuleError(
          "SHOW_TOO_HIGH",
          `You can only show with ${SHOW_MAX_TOTAL} points or fewer`,
        );
      }
      state.actionCount++;
      endRound(state, "show", player.id, events);
      return events;
    }

    default: {
      const exhaustive: never = action;
      throw new RuleError("INVALID_ACTION", `Unknown action: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export function applyAction(state: GameState, action: GameAction): EngineResult {
  const next = cloneState(state);
  const events = applyActionMutable(next, action);
  return { state: next, events };
}

export function chooseDiscard(cards: readonly string[]): string {
  if (cards.length === 0) throw new RuleError("CARD_NOT_IN_HAND", "No cards to discard");
  let best = cards[0]!;
  for (const id of cards) {
    const points = cardPoints(id);
    const bestPoints = cardPoints(best);
    if (points > bestPoints || (points === bestPoints && id < best)) {
      best = id;
    }
  }
  return best;
}

interface DropCandidate {
  action: GameAction;
  points: number;
  count: number;
}

/** Pick the drop that removes the most points; ties remove more cards, then set order. */
function chooseDrop(
  state: GameState,
  playerId: string,
  hand: readonly string[],
): GameAction | null {
  const candidates: DropCandidate[] = [];
  const open = openRank(state);
  if (open) {
    const matching = cardsOfRank(hand, open);
    if (matching.length > 0) {
      candidates.push({
        action: { type: "drop_open", playerId },
        points: handTotal(matching),
        count: matching.length,
      });
    }
  }
  for (const [rank, group] of rankGroups(hand)) {
    if (group.length < 3) continue;
    candidates.push({
      action: { type: "drop_set", playerId, rank },
      points: handTotal(group),
      count: group.length,
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.points - a.points || b.count - a.count);
  return candidates[0]!.action;
}

/**
 * Deterministic automatic turn used by the 45s timeout and bot takeover.
 * Performs a complete turn atomically: show, drop, or draw/take and discard.
 */
export function autoTurn(state: GameState, playerId: string): EngineResult {
  const next = cloneState(state);
  const player = requireTurn(next, playerId);
  const events: GameEvent[] = [];

  if (next.turnStage === "discard") {
    const cardId = chooseDiscard(next.hands[player.id] ?? []);
    events.push(...applyActionMutable(next, { type: "discard", playerId, cardId }));
    return { state: next, events };
  }

  const hand = next.hands[player.id] ?? [];
  if (handTotal(hand) <= SHOW_MAX_TOTAL) {
    events.push(...applyActionMutable(next, { type: "show", playerId }));
    return { state: next, events };
  }

  const drop = chooseDrop(next, playerId, hand);
  if (drop) {
    events.push(...applyActionMutable(next, drop));
    return { state: next, events };
  }

  const worst = chooseDiscard(hand);
  const open = openCard(next);
  let source: DrawSource = open !== null && cardPoints(open) < cardPoints(worst) ? "open" : "deck";
  if (source === "deck" && next.drawPile.length === 0 && next.discardPile.length <= 1) {
    source = "open";
  }

  events.push(...applyActionMutable(next, { type: "draw", playerId, source }));
  const discardId = chooseDiscard(next.hands[player.id] ?? []);
  events.push(...applyActionMutable(next, { type: "discard", playerId, cardId: discardId }));
  return { state: next, events };
}

export function beginNextRound(state: GameState): EngineResult {
  if (state.phase !== "round_end") {
    throw new RuleError("INVALID_PHASE", "The match is not between rounds");
  }
  const next = cloneState(state);
  const active = activePlayers(next);
  if (active.length < MIN_PLAYERS) {
    next.phase = "match_end";
    next.winnerId = active[0]?.id ?? next.winnerId;
    return { state: next, events: [] };
  }
  const nextDealer = nextActiveSeat(next, next.dealerSeat);
  const events = dealRound(next, next.round + 1, nextDealer);
  return { state: next, events };
}

export function replay(
  seed: string,
  players: readonly PlayerInit[],
  steps: readonly ReplayStep[],
  options: GameOptions = {},
): GameState {
  let state = createMatch(seed, players, options).state;
  for (const step of steps) {
    if (step.type === "next_round") {
      state = beginNextRound(state).state;
    } else if (step.type === "auto") {
      state = autoTurn(state, step.playerId).state;
    } else {
      state = applyAction(state, step).state;
    }
  }
  return state;
}
