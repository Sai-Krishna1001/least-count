import { schema, t, type SchemaType } from "@colyseus/schema";

/**
 * Public per-player state. This is safe to broadcast to every client: it never
 * contains card identities, only hand counts.
 */
export const PlayerState = schema(
  {
    id: t.string(),
    name: t.string(),
    seat: t.uint8(),
    score: t.uint16(),
    connected: t.boolean(),
    ready: t.boolean(),
    host: t.boolean(),
    eliminated: t.boolean(),
    bot: t.boolean(),
    cardCount: t.uint8(),
    roundPoints: t.int16(),
  },
  "PlayerState",
);

export type PlayerState = SchemaType<typeof PlayerState>;

export const RoomPhase = {
  Lobby: "lobby",
  Playing: "playing",
  RoundEnd: "round_end",
  MatchEnd: "match_end",
} as const;

export type RoomPhase = (typeof RoomPhase)[keyof typeof RoomPhase];

/**
 * Shared room state. Hands are deliberately absent: they are delivered to each
 * player over a targeted private message so the schema can never leak them.
 */
export const LeastCountState = schema(
  {
    phase: t.string(),
    rulesVersion: t.uint8(),
    round: t.uint16(),
    dealerSeat: t.int16(),
    turnSeat: t.int16(),
    turnStage: t.string(),
    turnDeadline: t.number(),
    serverTime: t.number(),
    turnLimit: t.uint16(),
    turnsTaken: t.uint16(),
    drawCount: t.uint16(),
    discardCount: t.uint16(),
    topDiscard: t.string(),
    pendingDrop: t.array("string"),
    targetScore: t.uint16(),
    jokerOnTop: t.boolean(),
    shownBy: t.string(),
    winnerId: t.string(),
    hostId: t.string(),
    seed: t.string(),
    lastRound: t.string(),
    status: t.string(),
    players: t.map(PlayerState),
  },
  "LeastCountState",
);

export type LeastCountState = SchemaType<typeof LeastCountState>;
