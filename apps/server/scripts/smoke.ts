/**
 * End-to-end smoke test against a running Least Count server.
 * Usage: pnpm --filter @least-count/server smoke
 */
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import { LeastCountState, ROOM_NAME, type HandMessage } from "@least-count/protocol";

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
  assert(/^\d{6}$/.test(host.roomId), "the table code is six digits");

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

  host.send("start", { targetScore: 150 });
  await waitUntil(() => host.state.phase === "playing", "match to start");
  await waitUntil(
    () => hostHand.current?.cards.length === 13 && guestHand.current?.cards.length === 13,
    "private hands",
  );

  const handCardIds = [...hostHand.current!.cards, ...guestHand.current!.cards];
  assert(new Set(handCardIds).size === 26, "both hands contain distinct cards");
  assert(host.state.targetScore === 150, "the host-selected target is applied");
  assert(host.state.drawCount > 0, "draw pile has cards");
  assert(host.state.jokerOnTop, "the deal places a joker on top of the draw pile");
  assert(host.state.topDiscard.length > 0, "discard pile has a visible top card");

  const hostId = host.sessionId;
  const isHostTurn = host.state.turnSeat === host.state.players.get(hostId)!.seat;
  const current = isHostTurn ? host : guest;
  const other = isHostTurn ? guest : host;
  const otherErrors = isHostTurn ? guestErrors : watchErrors(host);

  // Server must reject an action from the player who is not on turn.
  other.send("action", { type: "pick", source: "deck" });
  await waitUntil(() => otherErrors.messages.length > 0, "out-of-turn rejection");
  assert(
    otherErrors.messages.some((message) => /not this player's turn/i.test(message)),
    "out-of-turn action is rejected by the server",
  );

  // A fresh 13-card hand can never total 10 or less (two jokers and eight aces
  // already make 8, plus three twos make 14), so an opening show is illegal.
  const currentErrors = isHostTurn ? watchErrors(host) : guestErrors;
  const currentHand = isHostTurn ? hostHand : guestHand;
  current.send("action", { type: "show" });
  await waitUntil(() => currentErrors.messages.length > 0, "opening show rejection");
  assert(
    currentErrors.messages.some((message) => /10 points or fewer/i.test(message)),
    "the server rejects a show above the limit",
  );

  // The player on turn drops one card, then picks from the hidden deck. The
  // dropped card stays pending until the pick commits it to the discard pile.
  const drop = currentHand.current!.cards[0]!;
  current.send("action", { type: "drop", cardIds: [drop] });
  await waitUntil(
    () =>
      currentHand.current?.cards.length === 12 &&
      currentHand.current.mustPick &&
      currentHand.current.pendingDrop.length === 1,
    "one-card drop awaiting a pick",
  );
  current.send("action", { type: "pick", source: "deck" });
  await waitUntil(
    () =>
      currentHand.current?.cards.length === 13 &&
      !currentHand.current.mustPick &&
      currentHand.current.pendingDrop.length === 0,
    "thirteen-card hand after picking",
  );
  await waitUntil(
    () => host.state.discardCount >= 2 || guest.state.discardCount >= 2,
    "the dropped card to reach the public pile",
  );

  // The hand message describes the drop-then-pick turn for the v3 ruleset.
  assert(typeof currentHand.current!.mustPick === "boolean", "pick affordance is published");
  assert(Array.isArray(currentHand.current!.pendingDrop), "pending drops are published");
  assert(typeof currentHand.current!.canShow === "boolean", "show affordance is published");
  assert(
    currentHand.current!.pickedCardId === null ||
      typeof currentHand.current!.pickedCardId === "string",
    "the picked card id is published",
  );

  console.log("smoke OK:", {
    roomId: host.roomId,
    phase: host.state.phase,
    round: host.state.round,
    targetScore: host.state.targetScore,
    handSize: currentHand.current!.cards.length,
    handTotal: currentHand.current!.total,
    drawCount: host.state.drawCount,
    discardCount: host.state.discardCount,
  });

  await host.leave();
  await guest.leave();
  process.exit(0);
}

main().catch((error) => {
  console.error("smoke FAILED", error);
  process.exitCode = 1;
});
