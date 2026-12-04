import { z } from "zod";

export const MAX_NAME_LENGTH = 24;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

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

export const StartMessageSchema = z.object({}).optional();

export const DrawActionSchema = z.object({
  type: z.literal("draw"),
  source: z.enum(["deck", "discard"]),
});

export const DiscardActionSchema = z.object({
  type: z.literal("discard"),
  cardId: z.string().min(1),
});

export const CallActionSchema = z.object({
  type: z.literal("call"),
});

export const ActionMessageSchema = z.discriminatedUnion("type", [
  DrawActionSchema,
  DiscardActionSchema,
  CallActionSchema,
]);

export type ActionMessage = z.infer<typeof ActionMessageSchema>;

export interface HandMessage {
  cards: string[];
  total: number;
  drawnCardId: string | null;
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
  reason: "call" | "turn_limit";
  callerId: string | null;
  callSucceeded: boolean | null;
  hands: Record<string, string[]>;
  totals: Record<string, number>;
  roundPoints: Record<string, number>;
  scoresAfter: Record<string, number>;
  eliminated: string[];
  winnerId: string | null;
}

export const ROOM_NAME = "least_count";
export const STATE_VERSION = 1;

export function parseJson<T>(value: string, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
