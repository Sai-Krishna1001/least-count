# Architecture

Least Count is split into a pure rules engine, a shared protocol package, a stateful Colyseus
server, and a Next.js client. The server owns every decision; the client only renders snapshots and
sends intents.

```
Browser (Next.js / React)
  │  create / join / ready / start / action
  ▼
Colyseus room (apps/server)
  │  validates zod message → applies GameAction
  ▼
Pure engine (packages/engine)
  │  new GameState + GameEvent[]
  ▼
Room projects public state + targeted private hand messages
  │
  ▼
@colyseus/schema patches + private messages → every client
```

## Packages

### `packages/engine`

Pure, dependency-free TypeScript. No sockets, timers, I/O, `Date.now()` or `Math.random()`.

- `createMatch(players, options, seed)` builds a seeded match.
- `applyAction(state, action)` validates legality and returns `{ state, events }` without mutating
  the input.
- `autoTurn(state, playerId)` produces the atomic timed-out/bot turn defined in the rules.
- `beginNextRound(state)` deals the next round after the intermission.
- `replay(config, seed, steps)` reproduces a match from its recorded action log.
- The PRNG (mulberry32) state is part of `GameState`, so every shuffle — including mid-round
  reshuffles — is reproducible.
- Card identity is a stable string (`d1-H-10`, `joker-2`); arrays are never used as identity.
- Server-only fields live on `GameState` (`hands`, `drawPile`, `discardPile`); the room is
  responsible for never serialising them wholesale.

Engine phases: `playing` → `round_end` → `playing` … → `match_end`. A turn is `draw` then
`discard`. Actions are `draw`, `discard`, `call`, plus the non-client steps `next_round` and `auto`.

### `packages/protocol`

Shared contract used by both apps:

- Colyseus schema (`LeastCountState`, `PlayerState`) containing only public fields.
- Zod validators for join options, ready/start and every action.
- Message types: `hand` (private), `welcome`, `notice`, `error`.
- Shared public result shape and constants (`MIN_PLAYERS`, `MAX_PLAYERS`, `ROOM_NAME`).

Hands are deliberately absent from the schema. Adding them to shared state would leak every hand to
every client, so the type system and a Playwright leak test guard this boundary.

### `apps/server`

A single authoritative room class, `LeastCountRoom`.

- Join: validates the name, enforces lobby capacity and the match lock, assigns the next free seat,
  sends a private `welcome` and the current hand if a match is running.
- Lobby: ready toggles, host-only start, host transfer when the host leaves.
- Match: each accepted action is applied to the engine; resulting events drive notices, private
  hand updates and round/match transitions.
- Timers use Colyseus' clock and are cleared on dispose:
  - one turn deadline per turn (call or draw+discard auto-play),
  - an intermission deadline between rounds,
  - a bot-takeover deadline per disconnected player,
  - a periodic public server-time tick so countdowns stay honest.
- Reconnection: the Colyseus session identity is the player id. A reconnect token reclaims the same
  seat and private hand; it never creates a duplicate player. An armed turn timer is not reset by a
  reconnect, so dropping out is not a way to buy time.
- Bots: after `BOT_TAKEOVER_MS` disconnected the seat becomes bot-controlled and follows the same
  `autoTurn` policy. An explicit mid-match leave hands the seat to the bot permanently.
- HTTP: `GET /health` returns liveness plus uptime; CORS is pinned to `WEB_ORIGIN`.

### `apps/web`

A single-page game client. `use-game.ts` owns the Colyseus SDK connection and maps schema snapshots
to React state; `game-client.tsx` chooses a view:

| View   | Shown when                           |
| ------ | ------------------------------------ |
| Home   | No room joined                       |
| Lobby  | Joined, match not started            |
| Table  | `phase === "playing"` or `round_end` |
| Result | `phase === "match_end"`              |

Keeping one page avoids tearing down the websocket during navigation. The room code lives in the
`?room=` query so a refresh can reclaim the seat. The reconnection token is kept in
`sessionStorage` and replayed on load; the client also handles automatic reconnection after a
network drop and shows explicit connecting/away/offline states.

The hand comes only from the private `hand` message. The client never infers another player's
cards, and the table only shows public counts/back faces.

## State machine

```
                 join / leave (lobby only)
                           │
                      ┌────▼────┐
                      │  lobby  │  ready, host-only start
                      └────┬────┘
                           │ start (2–6 players, all connected ready)
                      ┌────▼────┐
        call / limit  │ playing │◄──────────────┐
                      └────┬────┘               │ intermission ends
                           │ round ends         │ (beginNextRound)
                      ┌────▼─────┐              │
                      │round_end ├──────────────┘
                      └────┬─────┘
                           │ elimination produces a winner
                      ┌────▼─────┐
                      │match_end │  standings + seed + final hands
                      └──────────┘
```

## Security model

| Threat                           | Mitigation                                                       |
| -------------------------------- | ---------------------------------------------------------------- |
| Acting out of turn / wrong phase | Engine checks player, phase, stage and turn seat on every action |
| Playing a card you do not hold   | Engine checks card id membership in the acting hand              |
| Reading another hand             | Hands never enter shared schema; private targeted messages only  |
| Guessing the draw pile           | Draw pile order stays server-side; only counts are public        |
| Joining after start              | Room locks at match start; late join is rejected                 |
| Duplicate seat on reconnect      | Reconnection token maps to the existing session id               |
| Dropping to dodge a deadline     | Turn timer stays armed across reconnect; auto-play still fires   |
| Forging host actions             | `start` is host-only; ready state is per-session                 |
| Oversized or malformed messages  | Zod validation on names, actions and payloads                    |
| Cross-origin browser access      | CORS restricted to the configured `WEB_ORIGIN`                   |

The client-side action throttle is a UX nicety, not a security control. The server re-validates
everything.

## Consistency and determinism

- All mutations happen in the room's event loop, one action at a time.
- State patches are produced by Colyseus schema serialisation; private messages are sent only to the
  owning client.
- The match seed is generated once per match and published at the end. The same seed plus the
  recorded action log reproduces the match through `replay()`, which the engine tests exercise over
  thousands of games.

## Known scaling boundary

Rooms live in one process. Horizontal scale would need a Colyseus presence/driver (Redis) so a room
is pinned to one process and reconnects find it; that is intentionally out of scope for this build.
A single Fly machine comfortably runs the load profile in [TESTING.md](TESTING.md).
