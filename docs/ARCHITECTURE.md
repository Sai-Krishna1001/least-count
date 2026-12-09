# Architecture

Least Count is split into a pure rules engine, a shared protocol package, a stateful Colyseus
server, and a Next.js client. The server owns every decision; the client only renders snapshots and
sends intents.

```
Browser (Next.js / React, installable PWA)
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

- `createMatch(seed, players, options)` builds a seeded match with a 106-card double deck, 13-card
  hands, one open card, and one joker reserved for the top of the closed pile.
- `applyAction(state, action)` validates legality and returns `{ state, events }` without mutating
  the input.
- `autoTurn(state, playerId)` produces the atomic timed-out/bot turn defined in the rules.
- `beginNextRound(state)` deals the next round after the intermission.
- `replay(seed, players, steps, options)` reproduces a match from its recorded action log.
- The PRNG (mulberry32) state is part of `GameState`, so every shuffle — including mid-round
  reshuffles — is reproducible.
- Card identity is a stable string (`d1-H-10`, `joker-2`); arrays are never used as identity.
- Server-only fields live on `GameState` (`hands`, `drawPile`, `discardPile`); the room is
  responsible for never serialising them wholesale.

Engine phases: `playing` → `round_end` → `playing` … → `match_end`.

Tables:

| Stage  | Meaning                                                |
| ------ | ------------------------------------------------------ |
| `drop` | The player must drop one card or a same-rank group     |
| `pick` | The player made a 1–2 card drop and must pick one card |

Turn-ending actions are `drop` (three or more commits immediately), `pick` (commits a 1–2 card
pending drop), and `show`. The non-client steps `next_round` and `auto` advance the match between
rounds and on timeouts/bot turns.

### `packages/protocol`

Shared contract used by both apps:

- Colyseus schema (`LeastCountState`, `PlayerState`) containing only public fields: phase, round,
  seats, scores, hand counts, turn stage, target, top open card, pending drop, draw/open pile counts,
  `jokerOnTop`, and the current shower.
- Zod validators for join options, ready/start and every action. The start message accepts an
  optional `targetScore` of 100, 150 or 200.
- Message types: `hand` (private), `welcome`, `notice`, `error`.
- The private `hand` message carries the player's cards, total, just-picked card id, pending drop,
  `mustPick` and `canShow` affordances computed by the server.
- Shared public result shape and constants (`MIN_PLAYERS`, `MAX_PLAYERS`, `ROOM_NAME`,
  `STATE_VERSION = 3`).

Hands are deliberately absent from the schema. Adding them to shared state would leak every hand to
every client, so the type system and a Playwright leak test guard this boundary.

### `apps/server`

A single authoritative room class, `LeastCountRoom`.

- Join: validates the name, enforces lobby capacity and the match lock, assigns the next free seat,
  sends a private `welcome` and the current hand if a match is running. Room creation reserves a
  unique six-digit table code before the room is inserted.
- Lobby: ready toggles, host-only start with a 100/150/200 target, host transfer when the host leaves.
- Match: each accepted action is applied to the engine; resulting events drive notices, private hand
  updates and round/match transitions.
- Timers use Colyseus' clock and are cleared on dispose:
  - one turn deadline per turn (show, drop/pick, or set-drop auto-play),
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
`?room=` query so a refresh can reclaim the seat. The reconnection token is kept in `sessionStorage`
and replayed on load; the client also handles automatic reconnection after a network drop and shows
explicit connecting/away/offline states.

The hand comes only from the private `hand` message. The client never infers another player's cards,
and the table only shows public counts/back faces. The table exposes the legal turn actions from
server-computed affordances: select one or more same-rank cards and drop, then pick from the closed
pile or take the open card, plus show when the server allows it.

The client is an installable PWA: `manifest.webmanifest` declares standalone display and
`orientation: "landscape"`, icons are served from `public/icons`, and a small service worker caches
the app shell for repeat launches. An install prompt appears when the browser fires
`beforeinstallprompt`.

## State machine

```
                 join / leave (lobby only)
                           │
                      ┌────▼────┐
                      │  lobby  │  ready, host-only start + target
                      └────┬────┘
                           │ start (2–6 players, all connected ready)
                      ┌────▼────┐
        show / limit  │ playing │◄──────────────┐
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

| Threat                           | Mitigation                                                            |
| -------------------------------- | --------------------------------------------------------------------- |
| Acting out of turn / wrong phase | Engine checks player, phase, stage and turn seat on every action      |
| Playing a card you do not hold   | Engine checks card id membership in the acting hand                   |
| Dropping cards you do not hold   | Engine recomputes the open-rank matches and 3+ set from the hand      |
| Showing above the limit          | Engine recomputes the hand total and rejects totals over 10           |
| Reading another hand             | Hands never enter shared schema; private targeted messages only       |
| Guessing the draw pile           | Draw pile order stays server-side; only counts and the open card show |
| Joining after start              | Room locks at match start; late join is rejected                      |
| Duplicate seat on reconnect      | Reconnection token maps to the existing session id                    |
| Dropping to dodge a deadline     | Turn timer stays armed across reconnect; auto-play still fires        |
| Forging host actions             | `start` and target selection are host-only; ready is per-session      |
| Oversized or malformed messages  | Zod validation on names, actions and payloads                         |
| Cross-origin browser access      | CORS restricted to the configured `WEB_ORIGIN`                        |

The client-side action throttle is a UX nicety, not a security control. The server re-validates
everything, including drop legality and show thresholds.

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
