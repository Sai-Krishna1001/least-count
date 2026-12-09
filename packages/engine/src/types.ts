export type Phase = "playing" | "round_end" | "match_end";
/** `drop` is the start of a turn; `pick` is after a one- or two-card drop. */
export type TurnStage = "drop" | "pick";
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
  readonly rulesVersion: 3;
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
  /** Cards dropped this turn that will join the discard pile once the player picks. */
  pendingDrop: string[];
  /** Public by rule: the deal places one joker on top of the closed deck. */
  jokerOnTop: boolean;
  /** Server-only. Never serialise this object directly to clients. */
  hands: Record<string, string[]>;
  showerId: string | null;
  roundResult: RoundResult | null;
  winnerId: string | null;
  players: PlayerState[];
  actionCount: number;
}

export type GameAction =
  | { type: "drop"; playerId: string; cardIds: string[] }
  | { type: "pick"; playerId: string; source: DrawSource }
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
  | { type: "dropped"; playerId: string; cardIds: string[]; pickRequired: boolean }
  | {
      type: "picked";
      playerId: string;
      source: DrawSource;
      cardId: string | null;
      committedCardIds: string[];
    }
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
  | "INVALID_DROP"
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
