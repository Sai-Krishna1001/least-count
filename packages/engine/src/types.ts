import type { Rank } from "./cards.js";

export type Phase = "playing" | "round_end" | "match_end";
/** `act` is the start of a turn; `discard` is after a draw or open-card take. */
export type TurnStage = "act" | "discard";
export type DrawSource = "deck" | "open";
export type RoundEndReason = "show" | "turn_limit";

export interface PlayerInit {
  readonly id: string;
  readonly name: string;
}

export interface GameOptions {
  readonly handSize?: number;
  /** Cumulative score at which a player is eliminated. */
  readonly targetScore?: number;
  readonly turnLimitPerPlayer?: number;
}

export interface GameConfig {
  readonly rulesVersion: 2;
  readonly handSize: number;
  readonly targetScore: number;
  readonly turnLimitPerPlayer: number;
}

export interface PlayerState {
  id: string;
  name: string;
  seat: number;
  score: number;
  eliminated: boolean;
}

export interface RoundResult {
  round: number;
  reason: RoundEndReason;
  showerId: string | null;
  /** `null` unless the round ended on a show. */
  showValid: boolean | null;
  hands: Record<string, string[]>;
  totals: Record<string, number>;
  roundPoints: Record<string, number>;
  scoresAfter: Record<string, number>;
  eliminated: string[];
  winnerId: string | null;
}

export interface GameState {
  config: GameConfig;
  seed: string;
  rngState: number;
  round: number;
  phase: Phase;
  dealerSeat: number;
  turnSeat: number;
  turnStage: TurnStage;
  turnsTaken: number;
  turnLimit: number;
  drawPile: string[];
  discardPile: string[];
  /** Public by rule: the deal places one joker on top of the closed deck. */
  jokerOnTop: boolean;
  /** Server-only. Never serialise this object directly to clients. */
  hands: Record<string, string[]>;
  drewFrom: DrawSource | null;
  showerId: string | null;
  roundResult: RoundResult | null;
  winnerId: string | null;
  players: PlayerState[];
  actionCount: number;
}

export type GameAction =
  | { type: "draw"; playerId: string; source: DrawSource }
  | { type: "discard"; playerId: string; cardId: string }
  | { type: "drop_open"; playerId: string }
  | { type: "drop_set"; playerId: string; rank: Rank }
  | { type: "show"; playerId: string };

export type ReplayStep = GameAction | { type: "next_round" } | { type: "auto"; playerId: string };

export type GameEvent =
  | {
      type: "round_started";
      round: number;
      dealerId: string;
      turnPlayerId: string;
      activePlayerIds: string[];
      jokerOnTop: boolean;
    }
  | { type: "turn_started"; playerId: string }
  | { type: "drew"; playerId: string; source: DrawSource; cardId: string | null }
  | { type: "discarded"; playerId: string; cardId: string }
  | { type: "dropped_open"; playerId: string; rank: Rank; cardIds: string[] }
  | { type: "dropped_set"; playerId: string; rank: Rank; cardIds: string[] }
  | { type: "shown"; playerId: string; total: number; valid: boolean }
  | {
      type: "round_ended";
      round: number;
      reason: RoundEndReason;
      showerId: string | null;
      showValid: boolean | null;
      winnerId: string | null;
    }
  | { type: "player_eliminated"; playerId: string }
  | { type: "match_ended"; winnerId: string };

export type RuleErrorCode =
  | "INVALID_PHASE"
  | "INVALID_PLAYER"
  | "NOT_YOUR_TURN"
  | "WRONG_STAGE"
  | "DRAW_PILE_EMPTY"
  | "OPEN_CARD_EMPTY"
  | "CARD_NOT_IN_HAND"
  | "NO_MATCHING_CARDS"
  | "SET_TOO_SMALL"
  | "SHOW_TOO_HIGH"
  | "NO_ACTIVE_PLAYERS"
  | "INVALID_ACTION"
  | "INVALID_CONFIG";

export class RuleError extends Error {
  public readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message: string) {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
}
