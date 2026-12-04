/**
 * End-to-end smoke test against a running Least Count server.
 * Usage: pnpm --filter @least-count/server smoke
 */
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import {
  LeastCountState,
  ROOM_NAME,
  parseJson,
  type HandMessage,
  type PublicRoundResult,
} from "@least-count/protocol";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:2567";

function waitUntil(check: () => boolean, label: string, timeoutMs = 8_000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (check()) return resolve();
    const started = Date.now();
    const interval = setInterval(() => {
      let ok = false;
      try {
        ok = check();
      } catch {
        ok = false;
      }
      if (ok) {
        clearInterval(interval);
        clearTimeout(timeout);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(interval);
        clearTimeout(timeout);
        reject(new Error(`Timed out waiting for ${label}`));
      }
    }, 20);
    const timeout = setTimeout(() => {
      clearInterval(interval);
      reject(new Error(`Timed out waiting for ${label}`));
    }, timeoutMs + 250);
  });
}

function watchHand(room: Room): { current: HandMessage | null } {
  const box: { current: HandMessage | null } = { current: null };
  room.onMessage("hand", (message: HandMessage) => {
    box.current = message;
  });
  return box;
}

function watchErrors(room: Room): { messages: string[] } {
  const box: { messages: string[] } = { messages: [] };
  room.onMessage("error", (message: { message: string }) => {
    box.messages.push(message.message);
  });
  return box;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main(): Promise<void> {
  const sdk = new ColyseusSDK(SERVER_URL);
  const host = await sdk.create(ROOM_NAME, { name: "Ada" }, LeastCountState);
  console.log(`created room ${host.roomId}`);

  const hostHand = watchHand(host);
  const guest = await sdk.joinById(host.roomId, { name: "Blaise" }, LeastCountState);
  const guestHand = watchHand(guest);
  const guestErrors = watchErrors(guest);

  for (const room of [host, guest]) {
    room.onMessage("welcome", () => {});
    room.onMessage("notice", () => {});
  }

  await waitUntil(() => host.state.players.size === 2, "two players in the lobby");

  host.send("ready", { ready: true });
  guest.send("ready", { ready: true });
  await waitUntil(
    () => [...host.state.players.values()].every((player) => player.ready),
    "both players ready",
  );

  host.send("start", {});
  await waitUntil(() => host.state.phase === "playing", "match to start");
  await waitUntil(
    () => hostHand.current?.cards.length === 5 && guestHand.current?.cards.length === 5,
    "private hands",
  );

  const handCardIds = [...hostHand.current!.cards, ...guestHand.current!.cards];
  assert(new Set(handCardIds).size === 10, "both hands contain distinct cards");
  assert(host.state.drawCount > 0, "draw pile has cards");
  assert(host.state.topDiscard.length > 0, "discard pile has a visible top card");

  const hostId = host.sessionId;
  const isHostTurn = host.state.turnSeat === host.state.players.get(hostId)!.seat;
  const current = isHostTurn ? host : guest;
  const other = isHostTurn ? guest : host;
  const otherErrors = isHostTurn ? guestErrors : watchErrors(host);

  // Server must reject an action from the player who is not on turn.
  other.send("action", { type: "draw", source: "deck" });
  await waitUntil(() => otherErrors.messages.length > 0, "out-of-turn rejection");
  assert(
    otherErrors.messages.some((message) => /not this player's turn/i.test(message)),
    "out-of-turn action is rejected by the server",
  );

  // The player on turn draws from the hidden deck, then discards.
  current.send("action", { type: "draw", source: "deck" });
  const currentHand = isHostTurn ? hostHand : guestHand;
  await waitUntil(() => currentHand.current?.cards.length === 6, "six-card hand after drawing");
  const discard = currentHand.current!.cards[0]!;
  current.send("action", { type: "discard", cardId: discard });
  await waitUntil(
    () => currentHand.current?.cards.length === 5 && currentHand.current.total >= 0,
    "five-card hand after discarding",
  );
  assert(
    host.state.discardCount >= 2 || guest.state.discardCount >= 2,
    "discarded card reached the public pile",
  );

  // The next player calls Least Count; the round must end and reveal every hand.
  const nextIsHost = host.state.turnSeat === host.state.players.get(hostId)!.seat;
  const caller = nextIsHost ? host : guest;
  caller.send("action", { type: "call" });
  await waitUntil(
    () => host.state.phase === "round_end" || host.state.phase === "match_end",
    "round to end after the call",
  );

  const result = parseJson<PublicRoundResult | null>(host.state.lastRound, null);
  assert(result !== null, "round result is published");
  assert(Object.keys(result.hands).length === 2, "both hands are revealed in the result");
  assert(
    Object.keys(result.totals).length === 2,
    "both hand totals are revealed in the result",
  );

  console.log("smoke OK:", {
    roomId: host.roomId,
    phase: host.state.phase,
    round: host.state.round,
    caller: result.callerId === hostId ? "Ada" : "Blaise",
    callSucceeded: result.callSucceeded,
    totals: result.totals,
  });

  await host.leave();
  await guest.leave();
}

main().catch((error) => {
  console.error("smoke FAILED", error);
  process.exitCode = 1;
});
