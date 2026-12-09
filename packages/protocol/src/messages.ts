import { z } from "zod";

export const MAX_NAME_LENGTH = 24;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

/** Host-selectable match targets. The last player under the target wins. */
export const TARGET_SCORES = [100, 150, 200] as const;
export type TargetScore = (typeof TARGET_SCORES)[number];
export const DEFAULT_TARGET_SCORE: TargetScore = 100;

export const PlayerNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters`);

export const JoinOptionsSchema = z.object({
  name: PlayerNameSchema,
});

export type JoinOptions = z.infer<typeof JoinOptionsSchema>;

/** The name sent by a reconnecting client. The seat is reclaimed by token. */
export const ReconnectOptionsSchema = z.object({
  name: PlayerNameSchema.optional(),
});

export const ReadyMessageSchema = z.object({
  ready: z.boolean(),
});

export type ReadyMessage = z.infer<typeof ReadyMessageSchema>;

export const TargetScoreSchema = z.union([z.literal(100), z.literal(150), z.literal(200)]);

/** Host-only: choose the match target before the deal. */
export const StartMessageSchema = z.object({
  targetScore: TargetScoreSchema.optional(),
});

export type StartMessage = z.infer<typeof StartMessageSchema>;

export const DropActionSchema = z.object({
  type: z.literal("drop"),
  cardIds: z.array(z.string().min(1)).min(1).max(8),
});

export const PickActionSchema = z.object({
  type: z.literal("pick"),
  source: z.enum(["deck", "open"]),
});

export const ShowActionSchema = z.object({
  type: z.literal("show"),
});

export const ActionMessageSchema = z.discriminatedUnion("type", [
  DropActionSchema,
  PickActionSchema,
  ShowActionSchema,
]);

export type ActionMessage = z.infer<typeof ActionMessageSchema>;

export interface HandMessage {
  cards: string[];
  total: number;
  /** The card this player just picked up, for a brief highlight. */
  pickedCardId: string | null;
  /** Cards this player dropped this turn; they commit when the pick is made. */
  pendingDrop: string[];
  /** True while the player must pick a card to finish the turn. */
  mustPick: boolean;
  canShow: boolean;
}

export interface WelcomeMessage {
  playerId: string;
  hostId: string;
}

export type ErrorCode =
  | "INVALID_MESSAGE"
  | "LOBBY_FULL"
  | "MATCH_STARTED"
  | "NOT_HOST"
  | "NOT_READY"
  | "NOT_ENOUGH_PLAYERS"
  | "TOO_MANY_PLAYERS"
  | "RULE_VIOLATION"
  | "INTERNAL";

export interface ErrorMessage {
  code: ErrorCode;
  message: string;
}

export type NoticeLevel = "info" | "success" | "warn";

export interface NoticeMessage {
  level: NoticeLevel;
  message: string;
}

/** Serialised into `LeastCountState.lastRound`. Revealed after the round ends. */
export interface PublicRoundResult {
  round: number;
  reason: "show" | "turn_limit";
  showerId: string | null;
  showValid: boolean | null;
  hands: Record<string, string[]>;
  totals: Record<string, number>;
  roundPoints: Record<string, number>;
  scoresAfter: Record<string, number>;
  eliminated: string[];
  winnerId: string | null;
}

export const ROOM_NAME = "least_count";
export const STATE_VERSION = 3;

export function parseJson<T>(value: string, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
