import { ColyseusSDK, type Room } from "@colyseus/sdk";
import {
  LeastCountState,
  ROOM_NAME,
  type HandMessage,
  type LeastCountState as LeastCountStateType,
} from "@least-count/protocol";
import { startServer, waitUntil, type RunningServer } from "../test/helpers.js";

/**
 * Real-server load test. By default it boots a throwaway game server with
 * forgiving timings, opens N rooms of M clients and plays legal turns for the
 * configured duration. Set LOAD_URL to target an already-running server.
 */

const URL_OVERRIDE = process.env.LOAD_URL;
const ROOMS = readInt("LOAD_ROOMS", 10, 1);
const PLAYERS = readInt("LOAD_PLAYERS", 6, 2, 6);
const SECONDS = readInt("LOAD_SECONDS", 20, 1);
const SHOW_CHANCE = readInt("LOAD_SHOW_CHANCE", 5, 0, 100);

type GameRoom = Room<unknown, LeastCountStateType>;

interface LoadClient {
  room: GameRoom;
  label: string;
  hand: HandMessage | null;
  errors: string[];
  pendingSince: number | null;
  lastActionAt: number;
  lastSignature: string;
  latencies: number[];
  actions: number;
}

interface LoadRoom {
  id: string;
  clients: LoadClient[];
}

function readInt(
  name: string,
  fallback: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function now(): number {
  return Date.now();
}

function watch(room: GameRoom, label: string): LoadClient {
  const client: LoadClient = {
    room,
    label,
    hand: null,
    errors: [],
    pendingSince: null,
    lastActionAt: 0,
    lastSignature: "",
    latencies: [],
    actions: 0,
  };
  room.onMessage("welcome", () => {});
  room.onMessage("notice", () => {});
  room.onMessage("hand", (message: HandMessage) => {
    client.hand = message;
    if (client.pendingSince !== null) {
      client.latencies.push(now() - client.pendingSince);
      client.pendingSince = null;
    }
  });
  room.onMessage("error", (message: { message?: string }) => {
    client.errors.push(message.message ?? "unknown error");
  });
  room.onError((code, reason) => {
    client.errors.push(`${code}: ${reason ?? "room error"}`);
  });
  return client;
}

async function connectRoom(sdk: ColyseusSDK, index: number): Promise<LoadRoom> {
  const host = watch(
    await sdk.create(ROOM_NAME, { name: `Load ${index}-0` }, LeastCountState),
    `room-${index}-player-0`,
  );
  const clients = [host];
  for (let seat = 1; seat < PLAYERS; seat++) {
    const room = await sdk.joinById(
      host.room.roomId,
      { name: `Load ${index}-${seat}` },
      LeastCountState,
    );
    clients.push(watch(room, `room-${index}-player-${seat}`));
  }

  await waitUntil(
    () =>
      host.room.state.players.size === PLAYERS &&
      [...host.room.state.players.values()].every((player) => player.connected),
    `room ${index} to fill`,
    20_000,
  );
  for (const client of clients) client.room.send("ready", { ready: true });
  await waitUntil(
    () => [...host.room.state.players.values()].every((player) => player.ready),
    `room ${index} to ready`,
    20_000,
  );
  clients[0]!.room.send("start", { targetScore: 200 });
  await waitUntil(() => host.room.state.phase === "playing", `room ${index} to start`, 20_000);
  await waitUntil(
    () => clients.every((client) => (client.hand?.cards.length ?? 0) === 13),
    `room ${index} hands`,
    20_000,
  );

  return { id: host.room.roomId, clients };
}

function act(client: LoadClient): void {
  const room = client.room;
  const state = room.state;
  if (state.phase !== "playing") return;
  const me = state.players.get(room.sessionId);
  if (!me || me.eliminated || me.seat !== state.turnSeat) return;
  if (client.pendingSince !== null) return;
  if (now() - client.lastActionAt < 30) return;

  // Public state can lag one patch behind the private hand update. Acting on
  // the same (round, seat, stage) twice would produce a real rule error, so
  // every action claims the signature until the server advances it.
  const signature = `${state.round}:${state.turnSeat}:${state.turnStage}`;
  if (signature === client.lastSignature) return;

  if (state.turnStage === "act" && client.hand?.cards.length === 13) {
    client.lastSignature = signature;
    client.lastActionAt = now();
    client.actions++;
    if (client.hand.canShow && Math.random() * 100 < SHOW_CHANCE) {
      client.pendingSince = now();
      room.send("action", { type: "show" });
    } else {
      client.pendingSince = now();
      room.send("action", { type: "draw", source: "deck" });
    }
    return;
  }

  if (state.turnStage === "discard" && client.hand?.cards.length === 14) {
    const cardId = client.hand.cards.at(-1);
    if (!cardId) return;
    client.lastSignature = signature;
    client.pendingSince = now();
    client.lastActionAt = now();
    client.actions++;
    room.send("action", { type: "discard", cardId });
  }
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? null;
}

async function main(): Promise<void> {
  let server: RunningServer | null = null;
  let url = URL_OVERRIDE;
  if (!url) {
    server = await startServer({
      TURN_TIMEOUT_MS: "30000",
      BOT_TAKEOVER_MS: "300000",
      BOT_MOVE_DELAY_MS: "100",
      RECONNECT_SECONDS: "30",
      ROUND_INTERMISSION_MS: "500",
      TURN_LIMIT_PER_PLAYER: "20",
    });
    url = server.url;
  }
  console.log(
    `[load] ${ROOMS} rooms x ${PLAYERS} players for ${SECONDS}s against ${url} (show chance ${SHOW_CHANCE}%)`,
  );

  const sdk = new ColyseusSDK(url);
  const startedAt = now();
  const connections = await Promise.allSettled(
    Array.from({ length: ROOMS }, (_, index) => connectRoom(sdk, index)),
  );
  const rooms = connections
    .filter((result): result is PromiseFulfilledResult<LoadRoom> => result.status === "fulfilled")
    .map((result) => result.value);
  const connectionFailures = connections
    .filter((result): result is PromiseRejectedResult => result.status === "rejected")
    .map((result) => String(result.reason));

  if (connectionFailures.length > 0) {
    console.error(`[load] ${connectionFailures.length} room(s) failed to connect:`);
    for (const failure of connectionFailures.slice(0, 5)) console.error(`  - ${failure}`);
  }

  const clients = rooms.flatMap((room) => room.clients);
  const loop = setInterval(() => {
    for (const client of clients) act(client);
  }, 20);

  await new Promise((resolve) => setTimeout(resolve, SECONDS * 1_000));
  clearInterval(loop);

  const durations = clients.flatMap((client) => client.latencies);
  const actions = clients.reduce((sum, client) => sum + client.actions, 0);
  const stateErrors = clients.flatMap((client) =>
    client.errors.map((error) => `${client.label}: ${error}`),
  );
  const elapsed = (now() - startedAt) / 1_000;

  const summary = {
    ok: connectionFailures.length === 0 && rooms.length === ROOMS && stateErrors.length === 0,
    rooms: rooms.length,
    expectedRooms: ROOMS,
    players: clients.length,
    seconds: Number(elapsed.toFixed(2)),
    actions,
    actionsPerSecond: Number((actions / elapsed).toFixed(1)),
    ackSamples: durations.length,
    ackP50Ms: percentile(durations, 50),
    ackP95Ms: percentile(durations, 95),
    ackP99Ms: percentile(durations, 99),
    connectionFailures,
    stateErrors: stateErrors.slice(0, 10),
    stateErrorCount: stateErrors.length,
  };
  console.log(JSON.stringify(summary, null, 2));

  await Promise.allSettled(clients.map((client) => client.room.leave()));
  if (server) await server.stop();
  if (!summary.ok) process.exitCode = 1;
}

main().catch(async (error: unknown) => {
  console.error("[load] failed:", error);
  process.exitCode = 1;
});
