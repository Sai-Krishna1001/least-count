# Least Count

A real-time, server-authoritative, hidden-information card game for **2–6 players**. Keep your
five-card hand as cheap as possible, then call **Least Count** before anyone else — but a call only
wins if your hand is strictly lower than every other hand.

- Live app: <https://least-count-sooty.vercel.app>
- Game server: <https://least-count.fly.dev/health>
- Rules: [docs/RULES.md](docs/RULES.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Testing: [docs/TESTING.md](docs/TESTING.md)
- Operations: [docs/RUNBOOK.md](docs/RUNBOOK.md)

![Least Count table](docs/screenshots/table-desktop.png)

## Stack

| Layer    | Choice                                                                 |
| -------- | ---------------------------------------------------------------------- |
| Web      | Next.js 16 (App Router), React 19, TypeScript                          |
| Realtime | Colyseus 0.18 authoritative rooms, `@colyseus/schema` 5                |
| Rules    | Pure TypeScript engine with seeded PRNG, replay and a 10,000-game soak |
| Tests    | Vitest (unit + server integration), Playwright (desktop/mobile e2e)    |
| Deploy   | Vercel (web) + Fly.io (stateful game server), Docker image verified    |
| Tooling  | pnpm workspace, ESLint, Prettier, GitHub Actions                       |

## Repository layout

```
apps/web             Next.js single-page game client (home, lobby, table, result)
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
| `ELIMINATION_THRESHOLD` | `100`   | Cumulative score that eliminates a player           |
| `TURN_LIMIT_PER_PLAYER` | `12`    | Round ends after this many turns per active player  |
| `CALLER_PENALTY`        | `20`    | Added to a failed caller's hand total               |

The web app reads `NEXT_PUBLIC_GAME_SERVER_URL` at build time (default
`http://localhost:2567`).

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

- All rule transitions run in the Colyseus room; clients only send validated `draw`, `discard`,
  `call`, `ready` and `start` intents.
- Hands live only on the server. They are delivered through targeted private `hand` messages, never
  in the shared schema, so a client can never observe another player's cards.
- Turn ownership, phase, stage, card ownership and action legality are re-checked server-side on
  every message. Out-of-turn and stale actions are rejected with an error.
- Hidden draw order never leaves the server; only counts and the top discard are public.
- The engine is pure and deterministic: seed + ordered actions reproduce a match exactly, which is
  what the replay and simulation tests assert.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the state machine and message flow.

## Screenshots

| Home                                       | Lobby                                        |
| ------------------------------------------ | -------------------------------------------- |
| ![Home](docs/screenshots/home-desktop.png) | ![Lobby](docs/screenshots/lobby-desktop.png) |

| Table desktop                                        | Table mobile                                       |
| ---------------------------------------------------- | -------------------------------------------------- |
| ![Table desktop](docs/screenshots/table-desktop.png) | ![Table mobile](docs/screenshots/table-mobile.png) |

| Round result                                         |
| ---------------------------------------------------- |
| ![Round result](docs/screenshots/result-desktop.png) |

Screenshots are generated from the real UI by `tests/screenshots/capture.spec.ts`; see
[docs/TESTING.md](docs/TESTING.md#screenshots).

## Non-goals

No accounts, matchmaking, spectators, chat, voice, betting, melds/wilds, or persistent profiles. The
ruleset is frozen in [docs/RULES.md](docs/RULES.md), including a table of explicit decisions made
where the original brief was truncated.
