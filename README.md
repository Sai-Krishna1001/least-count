# Least Count

A real-time, server-authoritative, hidden-information card game for **2–6 players**. Thirteen cards
each from two decks, one joker on top of the closed pile, and one goal: get your hand to **10 points
or fewer** and **show** before anyone else — but a show only wins if nobody is strictly lower.

The web client is an installable, landscape-oriented PWA that behaves like an Android app when added
to the home screen.

- Live app: <https://least-count-sooty.vercel.app>
- Game server: <https://least-count.fly.dev/health>
- Rules: [docs/RULES.md](docs/RULES.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Testing: [docs/TESTING.md](docs/TESTING.md)
- Operations: [docs/RUNBOOK.md](docs/RUNBOOK.md)

![Least Count table](docs/screenshots/table-desktop.png)

## The rules in one minute

- Two decks plus two jokers. Every player gets **13 cards**; one card is open and one joker sits on
  top of the closed pile.
- Card values: ace = 1, 2–10 face value, J/Q/K = 10, joker = **0**. Jokers are not wild.
- On your turn, either **show** or **drop then pick**:
  - drop one card, or a same-rank group, then pick from the closed pile or take the open card;
  - drop three or more cards of one rank to end your turn without picking; or
  - **show** at the start of your turn if your hand totals 10 or fewer.
- A show wins when no other active player is strictly lower. Ties for lowest are allowed.
- If the show is wrong, the shower scores the **highest hand total at the table**. The lowest hand
  always scores 0; everyone else adds their own total.
- Scores accumulate. The host picks a target of **100, 150 or 200** before the deal. Reach it and you
  are out; the last player under the target wins. Share a table with its six-digit code.

Full details, including the turn limit and timeout policy, are in [docs/RULES.md](docs/RULES.md).

## Stack

| Layer    | Choice                                                                 |
| -------- | ---------------------------------------------------------------------- |
| Web      | Next.js 16 (App Router), React 19, TypeScript, installable PWA         |
| Realtime | Colyseus 0.18 authoritative rooms, `@colyseus/schema` 5                |
| Rules    | Pure TypeScript engine with seeded PRNG, replay and a 10,000-game soak |
| Tests    | Vitest (unit + server integration), Playwright (desktop/mobile e2e)    |
| Deploy   | Vercel (web) + Fly.io (stateful game server), Docker image verified    |
| Tooling  | pnpm workspace, ESLint, Prettier, GitHub Actions                       |

## Repository layout

```
apps/web             Next.js single-page game client (home, lobby, table, result, PWA shell)
apps/server          Colyseus room, timers, bots, reconnect, health endpoint
packages/engine      Pure deterministic rules engine and replay
packages/protocol    Shared schema, message types, zod validators, constants
tests/e2e            Playwright desktop + mobile suites
docs                 Rules, architecture, testing, deployment, runbook, screenshots
```

## Quick start

Requirements: Node.js 22.12+, pnpm 10.

```bash
pnpm install
pnpm dev
```

- Web: <http://localhost:3000>
- Game server: <http://localhost:2567> (`GET /health`)

Open the web app in two browser windows (or a normal and a private window), create a table in one,
join with the code in the other, both press **Ready**, and the host starts the match.

### Configuration

Copy `.env.example` to `.env` for local overrides. The server reads:

| Variable                | Default | Meaning                                             |
| ----------------------- | ------- | --------------------------------------------------- |
| `PORT`                  | `2567`  | Game server port                                    |
| `WEB_ORIGIN`            | `*`     | Exact browser origin allowed by CORS                |
| `TURN_TIMEOUT_MS`       | `45000` | Turn deadline before the server auto-plays          |
| `BOT_TAKEOVER_MS`       | `60000` | Continuous disconnect before the bot takes the seat |
| `BOT_MOVE_DELAY_MS`     | `900`   | Bot thinking delay                                  |
| `RECONNECT_SECONDS`     | `300`   | Reconnection window                                 |
| `ROUND_INTERMISSION_MS` | `8000`  | Reveal/countdown between rounds                     |
| `TURN_LIMIT_PER_PLAYER` | `20`    | Round ends after this many turns per active player  |
| `TARGET_SCORE`          | `100`   | Default match target when a start message omits one |

The web app reads `NEXT_PUBLIC_GAME_SERVER_URL` at build time (default
`http://localhost:2567`).

## Install as an app

Open the deployed site in Chrome on Android (or any Chromium browser) and use the in-app **Install
app** button, or the browser's **Add to Home screen** action. The installed app:

- opens standalone, without browser chrome;
- locks to **landscape** via the web app manifest;
- uses safe-area insets so notches and gesture bars do not cover the table;
- caches the app shell with a service worker for fast repeat launches.

The game itself still requires a network connection to the Colyseus server.

## Scripts

```bash
pnpm dev            # build packages, then run web + server in parallel
pnpm build          # production build of every package
pnpm verify         # format check, lint, typecheck, unit/integration tests, build
pnpm test           # Vitest: engine, simulation, server integration
pnpm test:e2e       # Playwright desktop + mobile suites
pnpm test:live      # browser smoke against the deployed Vercel + Fly URLs
pnpm load           # real-server load harness (defaults: 10 rooms x 6 players x 20s)
pnpm format         # rewrite formatting
```

Useful focused commands:

```bash
pnpm --filter @least-count/engine test
pnpm exec playwright test --project=desktop
pnpm exec playwright test --project=mobile
LOAD_ROOMS=20 LOAD_PLAYERS=6 LOAD_SECONDS=20 pnpm load
```

## How the game is protected

- All rule transitions run in the Colyseus room; clients only send validated `drop`, `pick`,
  `show`, `ready` and `start` intents.
- Table codes are unique six-digit strings reserved server-side before a room is created.
- Hands live only on the server. They are delivered through targeted private `hand` messages, never
  in the shared schema, so a client can never observe another player's cards.
- Turn ownership, phase, stage, card ownership, drop legality and the show threshold are re-checked
  server-side on every message. Out-of-turn and stale actions are rejected with an error.
- Hidden draw order never leaves the server; only counts, the top open card, and whether the top of
  the closed pile is the reserved joker are public.
- The engine is pure and deterministic: seed + ordered actions reproduce a match exactly, which is
  what the replay and simulation tests assert.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the state machine and message flow.

## Screenshots

| Home                                       | Lobby                                        |
| ------------------------------------------ | -------------------------------------------- |
| ![Home](docs/screenshots/home-desktop.png) | ![Lobby](docs/screenshots/lobby-desktop.png) |

| Table desktop                                        | Table mobile landscape                             |
| ---------------------------------------------------- | -------------------------------------------------- |
| ![Table desktop](docs/screenshots/table-desktop.png) | ![Table mobile](docs/screenshots/table-mobile.png) |

| Round result                                         |
| ---------------------------------------------------- |
| ![Round result](docs/screenshots/result-desktop.png) |

Screenshots are generated from the real UI by `tests/screenshots/capture.spec.ts`; see
[docs/TESTING.md](docs/TESTING.md#screenshots).

## Non-goals

No accounts, matchmaking, spectators, chat, voice, betting, or persistent profiles. The ruleset is
frozen in [docs/RULES.md](docs/RULES.md), including the explicit decisions table.
