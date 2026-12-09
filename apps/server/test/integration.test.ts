import { afterEach, describe, expect, it } from "vitest";
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import {
  LeastCountState,
  ROOM_NAME,
  parseJson,
  type HandMessage,
  type LeastCountState as LeastCountStateType,
  type PublicRoundResult,
} from "@least-count/protocol";
import { startServer, waitForRoomEvent, waitUntil, type RunningServer } from "./helpers.js";

type GameRoom = Room<unknown, LeastCountStateType>;

interface ClientPair {
  room: GameRoom;
  errors: string[];
  hands: HandMessage[];
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    try {
      await cleanup?.();
    } catch {
      // Best-effort teardown; a failed room is not a test failure.
    }
  }
});

async function launch(
  env: Record<string, string> = {},
): Promise<{ server: RunningServer; sdk: ColyseusSDK }> {
  const server = await startServer(env);
  cleanups.push(server.stop);
  return { server, sdk: new ColyseusSDK(server.url) };
}

function watch(room: GameRoom): ClientPair {
  const pair: ClientPair = { room, errors: [], hands: [] };
  room.onMessage("welcome", () => {});
  room.onMessage("notice", () => {});
  room.onMessage("error", (message: { message?: string }) => {
    pair.errors.push(message.message ?? "unknown error");
  });
  room.onMessage("hand", (message: HandMessage) => {
    pair.hands.push(message);
  });
  return pair;
}

function hand(pair: ClientPair): HandMessage | undefined {
  return pair.hands.at(-1);
}

function playerAtTurn(room: GameRoom, players: Map<string, ClientPair>): ClientPair {
  const turnSeat = room.state.turnSeat;
  for (const [id, pair] of players) {
    if (room.state.players.get(id)?.seat === turnSeat) return pair;
  }
  throw new Error(`No client at turn seat ${turnSeat}`);
}

function seatOf(room: GameRoom, sessionId: string): number {
  const seat = room.state.players.get(sessionId)?.seat;
  if (seat === undefined) throw new Error(`No player ${sessionId}`);
  return seat;
}

async function startMatch(
  host: ClientPair,
  others: ClientPair[],
  expectPlayers: number,
  options: { targetScore?: 100 | 150 | 200 } = {},
): Promise<void> {
  await waitUntil(
    () =>
      host.room.state.players.size === expectPlayers &&
      [...host.room.state.players.values()].every((player) => player.connected),
    "all players to join the lobby",
  );
  for (const pair of [host, ...others]) {
    pair.room.send("ready", { ready: true });
  }
  await waitUntil(
    () => [...host.room.state.players.values()].every((player) => player.ready),
    "every player to be ready",
  );
  host.room.send("start", options);
  await waitUntil(() => host.room.state.phase === "playing", "the match to start");
  for (const pair of [host, ...others]) {
    await waitUntil(() => hand(pair)?.cards.length === 13, "a thirteen-card private hand");
  }
}

async function dropAndPick(
  pair: ClientPair,
  host: ClientPair,
  roundAtStart: number,
): Promise<void> {
  const before = hand(pair)?.cards.length ?? 0;
  // A turn can end the round. When it does, the next round may be dealt (and
  // eliminated seats emptied) before the private hand message for the pick
  // is observed, so also accept a round/phase transition as turn completion.
  const roundOver = () =>
    host.room.state.round !== roundAtStart ||
    host.room.state.phase === "round_end" ||
    host.room.state.phase === "match_end";

  const cardId = hand(pair)!.cards[0]!;
  pair.room.send("action", { type: "drop", cardIds: [cardId] });
  await waitUntil(() => hand(pair)?.pendingDrop.length === 1 || roundOver(), "the pending drop");
  if (roundOver()) return;
  pair.room.send("action", { type: "pick", source: "deck" });
  await waitUntil(() => hand(pair)?.cards.length === before || roundOver(), "the picked card");
}

async function playOneRound(host: ClientPair, players: Map<string, ClientPair>): Promise<void> {
  const round = host.room.state.round;
  let guard = 0;
  while (host.room.state.phase === "playing" && host.room.state.round === round && guard < 40) {
    guard++;
    const current = playerAtTurn(host.room, players);
    const turns = host.room.state.turnsTaken;
    await dropAndPick(current, host, round);
    await waitUntil(
      () =>
        host.room.state.turnsTaken > turns ||
        host.room.state.phase !== "playing" ||
        host.room.state.round !== round,
      "the turn to advance",
    );
  }
}

async function closeAll(pairs: ClientPair[]): Promise<void> {
  for (const pair of pairs) {
    await pair.room.leave().catch(() => undefined);
  }
}

describe("least count room", () => {
  it("runs a lobby, validates turns, ends a round, advances rounds, reconnects and seats a bot", async () => {
    const { sdk } = await launch({
      TURN_TIMEOUT_MS: "10000",
      BOT_TAKEOVER_MS: "10000",
      BOT_MOVE_DELAY_MS: "100",
      RECONNECT_SECONDS: "20",
      ROUND_INTERMISSION_MS: "150",
      TURN_LIMIT_PER_PLAYER: "1",
    });

    const host = watch(await sdk.create(ROOM_NAME, { name: "Ada" }, LeastCountState));
    const guest = watch(await sdk.joinById(host.room.roomId, { name: "Blaise" }, LeastCountState));
    const players = new Map<string, ClientPair>([
      [host.room.sessionId, host],
      [guest.room.sessionId, guest],
    ]);

    await waitUntil(() => host.room.state.players.size === 2, "both players in the lobby");
    expect(host.room.state.hostId).toBe(host.room.sessionId);
    expect(host.room.roomId).toMatch(/^\d{6}$/);

    // The host cannot start before everyone is ready.
    host.room.send("start", {});
    const startError = (await waitForRoomEvent(host.room, "error")) as {
      code: string;
      message: string;
    };
    expect(startError.code).toBe("NOT_READY");

    // A room that has started cannot be joined by someone new.
    await startMatch(host, [guest], 2, { targetScore: 150 });
    expect(host.room.state.targetScore).toBe(150);
    await expect(
      sdk.joinById(host.room.roomId, { name: "Latecomer" }, LeastCountState),
    ).rejects.toThrow(/already started|locked/i);

    const hostHand = hand(host)!;
    const guestHand = hand(guest)!;
    expect(hostHand.cards).toHaveLength(13);
    expect(guestHand.cards).toHaveLength(13);
    expect(hostHand.total).toBeGreaterThan(0);
    expect(hostHand.cards).not.toEqual(guestHand.cards);
    expect(host.room.state.jokerOnTop).toBe(true);

    const current = playerAtTurn(host.room, players);
    const other = current === host ? guest : host;

    // Out-of-turn actions are rejected with a rule error.
    other.room.send("action", { type: "pick", source: "deck" });
    await waitUntil(
      () => other.errors.some((message) => /not this player's turn/i.test(message)),
      "an out-of-turn rejection",
    );

    // A fresh thirteen-card hand is always above the show limit.
    current.room.send("action", { type: "show" });
    await waitUntil(
      () => current.errors.some((message) => /10 points or fewer/i.test(message)),
      "the show to be rejected",
    );

    // Each player takes one turn; with a per-player limit of one the round ends.
    await dropAndPick(current, host, host.room.state.round);
    await waitUntil(
      () => host.room.state.discardCount >= 2,
      "the discarded card to reach the public pile",
    );
    await dropAndPick(other, host, host.room.state.round);
    await waitUntil(() => host.room.state.phase === "round_end", "the round to end");
    const result = parseJson<PublicRoundResult | null>(host.room.state.lastRound, null);
    expect(result).not.toBeNull();
    expect(result!.reason).toBe("turn_limit");
    expect(result!.showerId).toBeNull();
    expect(Object.keys(result!.hands)).toHaveLength(2);
    expect(Object.keys(result!.totals)).toHaveLength(2);

    // The intermission automatically deals the next round.
    await waitUntil(
      () => host.room.state.phase === "playing" && host.room.state.round === 2,
      "round two to start automatically",
      10_000,
    );
    await waitUntil(() => hand(host)?.cards.length === 13, "round two private hands");

    // Simulate a network drop. The SDK reconnects and the server keeps the seat.
    guest.room.reconnection.minUptime = 0;
    guest.room.reconnection.delay = 50;
    guest.room.reconnection.minDelay = 50;
    const reconnected = new Promise<void>((resolve) => {
      guest.room.onReconnect(() => resolve());
    });
    void guest.room.leave(false);
    await waitUntil(
      () => host.room.state.players.get(guest.room.sessionId)?.connected === false,
      "the server to mark the guest disconnected",
    );
    await reconnected;
    await waitUntil(
      () => host.room.state.players.get(guest.room.sessionId)?.connected === true,
      "the guest to reclaim the seat",
    );

    // A deliberate leave mid-match hands the seat to a bot.
    await guest.room.leave();
    await waitUntil(
      () => host.room.state.players.get(guest.room.sessionId)?.bot === true,
      "the bot to take over the abandoned seat",
    );

    await closeAll([host, guest]);
  }, 40_000);

  it("ends rounds at the turn limit, eliminates players and crowns a winner", async () => {
    const { sdk } = await launch({
      TURN_TIMEOUT_MS: "10000",
      BOT_TAKEOVER_MS: "10000",
      BOT_MOVE_DELAY_MS: "50",
      RECONNECT_SECONDS: "20",
      ROUND_INTERMISSION_MS: "50",
      TURN_LIMIT_PER_PLAYER: "1",
    });

    const host = watch(await sdk.create(ROOM_NAME, { name: "Ada" }, LeastCountState));
    const guest = watch(await sdk.joinById(host.room.roomId, { name: "Blaise" }, LeastCountState));
    const third = watch(await sdk.joinById(host.room.roomId, { name: "Cora" }, LeastCountState));
    const all = [host, guest, third];
    const players = new Map<string, ClientPair>(all.map((pair) => [pair.room.sessionId, pair]));

    await startMatch(host, [guest, third], 3, { targetScore: 100 });
    expect(new Set(all.map((pair) => seatOf(host.room, pair.room.sessionId))).size).toBe(3);

    let guard = 0;
    while (host.room.state.phase !== "match_end" && guard < 20) {
      guard++;
      if (host.room.state.phase === "playing") {
        await playOneRound(host, players);
        continue;
      }
      if (host.room.state.phase === "round_end") {
        const round = parseJson<PublicRoundResult | null>(host.room.state.lastRound, null);
        expect(round?.reason).toBe("turn_limit");
        await waitUntil(
          () => host.room.state.phase === "playing" || host.room.state.phase === "match_end",
          "the next round or the match end",
          5_000,
        );
      }
    }

    expect(host.room.state.phase).toBe("match_end");
    const result = parseJson<PublicRoundResult | null>(host.room.state.lastRound, null);
    expect(result).not.toBeNull();
    expect(result!.reason).toBe("turn_limit");
    expect(result!.eliminated.length).toBeGreaterThan(0);
    expect(host.room.state.seed).toBeTruthy();
    expect(host.room.state.winnerId).toBeTruthy();
    expect(host.room.state.players.get(host.room.state.winnerId)?.eliminated).toBe(false);

    const publicEliminated = [...host.room.state.players.values()]
      .filter((player) => player.eliminated)
      .map((player) => player.id)
      .sort();
    const overTarget = [...host.room.state.players.values()]
      .filter((player) => player.score >= host.room.state.targetScore)
      .map((player) => player.id)
      .sort();
    expect(publicEliminated).toEqual(overTarget);
    expect(result!.eliminated.every((id) => publicEliminated.includes(id))).toBe(true);

    await closeAll(all);
  }, 40_000);

  it("plays a timed-out turn automatically and takes over a dropped seat with a bot", async () => {
    const { sdk } = await launch({
      TURN_TIMEOUT_MS: "500",
      BOT_TAKEOVER_MS: "700",
      BOT_MOVE_DELAY_MS: "50",
      RECONNECT_SECONDS: "1",
      ROUND_INTERMISSION_MS: "100",
      TURN_LIMIT_PER_PLAYER: "20",
    });

    const host = watch(await sdk.create(ROOM_NAME, { name: "Ada" }, LeastCountState));
    const guest = watch(await sdk.joinById(host.room.roomId, { name: "Blaise" }, LeastCountState));

    await startMatch(host, [guest], 2);
    const firstSeat = host.room.state.turnSeat;
    await waitUntil(
      () => host.room.state.turnSeat !== firstSeat,
      "the server to play a timed-out turn",
      5_000,
    );

    guest.room.reconnection.enabled = false;
    void guest.room.leave(false);
    await waitUntil(
      () => host.room.state.players.get(guest.room.sessionId)?.connected === false,
      "the guest seat to drop",
    );
    await waitUntil(
      () => host.room.state.players.get(guest.room.sessionId)?.bot === true,
      "the bot takeover",
      5_000,
    );

    await closeAll([host, guest]);
  }, 40_000);

  it("allows only the configured web origin through matchmaking CORS", async () => {
    const { server } = await launch({ WEB_ORIGIN: "https://allowed.example" });
    const preflight = (origin: string) =>
      fetch(`${server.url}/matchmake/joinOrCreate/${ROOM_NAME}`, {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });

    const allowed = await preflight("https://allowed.example");
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://allowed.example");

    const denied = await preflight("https://evil.example");
    expect(denied.headers.get("access-control-allow-origin")).not.toBe("https://evil.example");
    expect(denied.headers.get("access-control-allow-origin")).toBe("https://allowed.example");
  });
});
