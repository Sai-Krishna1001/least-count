export type Phase = "playing" | "round_end" | "match_end";
export type TurnStage = "draw" | "discard";
export type DrawSource = "deck" | "discard";
export type RoundEndReason = "call" | "turn_limit";

export interface PlayerInit {
  readonly id: string;
  readonly name: string;
}

export interface GameOptions {
  readonly handSize?: number;
  readonly eliminationThreshold?: number;
  readonly turnLimitPerPlayer?: number;
  readonly callerPenalty?: number;
}

export interface GameConfig {
  readonly rulesVersion: 1;
  readonly handSize: number;
  readonly eliminationThreshold: number;
  readonly turnLimitPerPlayer: number;
  readonly callerPenalty: number;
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
  callerId: string | null;
  callSucceeded: boolean | null;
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
  /** Server-only. Never serialise this object directly to clients. */
  hands: Record<string, string[]>;
  drewFrom: DrawSource | null;
  calledBy: string | null;
  roundResult: RoundResult | null;
  winnerId: string | null;
  players: PlayerState[];
  actionCount: number;
}

export type GameAction =
  | { type: "draw"; playerId: string; source: DrawSource }
  | { type: "discard"; playerId: string; cardId: string }
  | { type: "call"; playerId: string };

export type ReplayStep = GameAction | { type: "next_round" } | { type: "auto"; playerId: string };

export type GameEvent =
  | {
      type: "round_started";
      round: number;
      dealerId: string;
      turnPlayerId: string;
      activePlayerIds: string[];
    }
  | { type: "turn_started"; playerId: string }
  | { type: "drew"; playerId: string; source: DrawSource; cardId: string | null }
  | { type: "discarded"; playerId: string; cardId: string }
  | { type: "called"; playerId: string }
  | {
      type: "round_ended";
      round: number;
      reason: RoundEndReason;
      callerId: string | null;
      callSucceeded: boolean | null;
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
  | "CARD_NOT_IN_HAND"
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
