# Testing

The suite has four layers. `pnpm verify` runs the first three plus lint, formatting, typechecking and
production builds; `pnpm test:e2e` runs the browser suites, and `pnpm load` exercises real sockets.

## Commands

```bash
pnpm verify        # format:check + lint + typecheck + unit/integration + build
pnpm test          # Vitest only
pnpm test:e2e      # Playwright desktop/mobile match suites + non-terminal round suite
pnpm load          # 10 rooms x 6 players x 20s by default
pnpm screenshots   # regenerate docs/screenshots from the real UI
```

## 1. Engine unit tests (`packages/engine`)

37 tests across four files:

- **cards** — 108 unique card IDs, correct point values, stable identities.
- **rng** — mulberry32 determinism, Fisher–Yates reproducibility and range.
- **engine** — setup, dealer/turn rotation, call legality, tie-for-lowest failure, failed-call
  penalty, turn limit, deck reshuffle, elimination, match winner, auto-turn policy, replay
  equality, and rejection of illegal actions (out of turn, wrong stage, card not held).
- **simulation** — plays 10,000 complete seeded matches with a deterministic bot policy and asserts
  invariants after every action.

The simulation covers roughly 232 turns and 6 rounds per match (about 7–8 seconds of CPU). Invariants
include: exactly one card per physical card, hand sizes never exceed six or fall below five outside a
round end, scores only ever increase, no action occurs out of turn, every round ends in bounded
turns, and every match produces exactly one winner.

## 2. Server integration tests (`apps/server`)

Three Vitest suites spawn a real Colyseus server on a free port with fast timings and connect real
SDK clients:

1. **Lobby and a called round** — create/join, invalid action rejection, out-of-turn call rejection,
   private hands differ, call resolves the round, intermission, reconnect keeps the seat, bot
   takeover after disconnect.
2. **Turn-limit elimination** — a round that reaches the turn cap produces the documented scores and
   an eliminated player; the match crowns a winner.
3. **Timeout and bot** — the 45-second (test-scaled) deadline auto-plays a complete turn, and a
   disconnected seat is taken over by the bot after the takeover window.

These tests use the same authoritative room code as production; there is no mock server.

## 3. Playwright end-to-end (`tests/e2e`)

Both projects run against a real Next dev server and a real Colyseus server started by the Playwright
`webServer` array. No test-only shortcuts or seeded hands are used — every action goes through the
real UI and server validation.

| Project | Spec              | Coverage                                                                                                                                                               |
| ------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| desktop | `desktop.spec.ts` | create/join, ready/start, hidden-hand leak check, illegal caller check, draw/discard, call, match end, winner, elimination, seed, final hands, desktop layout overflow |
| desktop | `desktop.spec.ts` | network offline → automatic reconnect, same five cards, no duplicate seat, full reload reclaims the seat                                                               |
| desktop | `desktop.spec.ts` | home and lobby fit a 1366×768 viewport with no horizontal overflow                                                                                                     |
| mobile  | `mobile.spec.ts`  | full called round from a Pixel 7 viewport, winner shown, no horizontal overflow at any step                                                                            |
| desktop | `round.spec.ts`   | a non-terminal round reveals all ten cards, shows the next-round countdown, and deals round two automatically                                                          |

The desktop match suite runs with `ELIMINATION_THRESHOLD=1` so one called round ends the match
deterministically; the separate round suite uses the normal 100-point limit to exercise the
intermission and second deal. Both configurations are real server settings, not client mocks.

### Hidden-information check

The desktop suite reads the `data-card-id` values of both players' rendered hands and asserts:

- each player has five unique IDs,
- the two hands share no card,
- the shared page DOM never contains the opponent's card IDs before the round result.

Hands travel only through the private `hand` message; a regression that moved them into the schema
would fail this test.

## 4. Load test (`pnpm load`)

`apps/server/scripts/load.ts` boots a throwaway server (or targets `LOAD_URL`) and drives real
clients through legal turns. It reports connection failures, rule errors, actions/second and
acknowledgement latency percentiles.

Recorded result (local, Apple Silicon):

```
20 rooms x 6 players (120 clients) for 20s
actions: 7,102 (351.2/s)
ack p50 2 ms · p95 4 ms · p99 4 ms
connection failures: 0 · state errors: 0
```

CI runs a smaller profile (20 rooms x 3 players x 15s) to keep the job fast while still covering
concurrent rooms.

## Manual smoke test

```bash
pnpm dev
# browser 1: http://localhost:3000 → Create table
# browser 2: open the invite link → Join
# ready both, start, play a turn, call, watch the result
# reload browser 2 mid-round → seat and hand are reclaimed
```

## Screenshots

`pnpm screenshots` starts the app on separate ports (3500/2867) and captures the real interface at
desktop and phone viewports into `docs/screenshots/`. The spec asserts the expected UI state
(home, two-player lobby, five-card hand, ten revealed cards on the result) before each capture, so a
stale or blank screenshot fails the run. The images are committed so the README renders on a clean
checkout.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request: frozen install, `pnpm verify`,
Chromium install, `pnpm test:e2e`, and a 20-room load profile. Playwright traces, screenshots and
videos are uploaded when a job fails.
