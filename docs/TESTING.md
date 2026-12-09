# Testing

The suite has four layers. `pnpm verify` runs the first three plus lint, formatting, typechecking and
production builds; `pnpm test:e2e` runs the browser suites, and `pnpm load` exercises real sockets.

## Commands

```bash
pnpm verify        # format:check + lint + typecheck + unit/integration + build
pnpm test          # Vitest only
pnpm test:e2e      # Playwright desktop/mobile match suites + non-terminal round suite
pnpm test:live     # Playwright smoke against the deployed Vercel + Fly URLs
pnpm load          # 10 rooms x 6 players x 20s by default
pnpm screenshots   # regenerate docs/screenshots from the real UI
```

## 1. Engine unit tests (`packages/engine`)

**45 tests across four files:**

- **cards** — 106 unique card IDs, point values (joker = 0), rank helpers, 13-card hand size and the
  10-point show limit.
- **rng** — mulberry32 determinism, Fisher–Yates reproducibility and range.
- **engine** — setup, dealer/turn rotation, the joker on top of the closed pile, all four turn
  actions, drop legality, show threshold, valid and wrong shows, tie-for-lowest scoring, turn limit,
  deck reshuffle, elimination, match target, match winner, auto-turn policy, replay equality, and
  rejection of illegal actions (out of turn, wrong stage, card not held, drop not held, show above
  10).
- **simulation** — plays 10,000 complete seeded matches with a deterministic bot policy and asserts
  invariants after every action.

The simulation covers roughly 130 turns and 3–4 rounds per match (about 13.5 seconds of CPU).
Invariants include: exactly one card per physical card, hand sizes never leave the legal range,
scores only ever increase, no action occurs out of turn, every round ends in bounded turns, every
show is legal when attempted, and every match produces exactly one winner.

## 2. Server integration tests (`apps/server`)

Four Vitest integration tests spawn a real Colyseus server on a free port with fast timings and
connect real SDK or HTTP clients:

1. **Lobby, turns and transitions** — create/join with a six-digit table code, invalid action rejection,
   out-of-turn rejection, 13-card private hands, drop-then-pick, a show rejection above the 10-point
   limit, a turn-limit round, intermission, reconnect keeps the seat, and bot takeover after
   disconnect.
2. **Turn-limit elimination** — repeated rounds at the turn cap apply the documented scores, eliminate
   players at the target and crown a winner.
3. **Timeout and bot** — the 45-second (test-scaled) deadline auto-plays a complete turn, and a
   disconnected seat is taken over by the bot after the takeover window.
4. **CORS** — with `WEB_ORIGIN` set, only that origin is advertised; a different request origin is
   never echoed back, so browsers on other origins are blocked.

These tests use the same authoritative room code as production; there is no mock server.

## 3. Playwright end-to-end (`tests/e2e`)

Both projects run against a real Next dev server and a real Colyseus server started by the Playwright
`webServer` array. No test-only shortcuts or seeded hands are used — every action goes through the
real UI and server validation.

| Project | Spec              | Coverage                                                                                                                                                                                      |
| ------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| desktop | `desktop.spec.ts` | create/join, ready/start with target, hidden-hand leak check, 13-card hands, out-of-turn banner, drop-then-pick, a full match to the 100-point target, winner, elimination, seed, final hands |
| desktop | `desktop.spec.ts` | network offline → automatic reconnect, same 13 cards, no duplicate seat, full reload reclaims the seat                                                                                        |
| desktop | `desktop.spec.ts` | home, lobby and all three target buttons fit a desktop viewport with no horizontal overflow                                                                                                   |
| mobile  | `mobile.spec.ts`  | offline reconnect keeps the seat and hand, then a full round to the turn limit and reveal on a Pixel 7 landscape viewport, with no horizontal overflow and no table scrolling at any step     |
| desktop | `round.spec.ts`   | a non-terminal round reveals all 26 cards, shows the next-round countdown, and deals round two automatically                                                                                  |

The desktop/mobile suite runs with `TURN_LIMIT_PER_PLAYER=2` so each round closes after four turns
and the match reaches 100 points in a few real rounds. The screenshots suite uses
`TURN_LIMIT_PER_PLAYER=1`; the round suite uses 2. All are real server settings, not client mocks.

### Hidden-information check

The desktop suite reads the `data-card-id` values of both players' rendered hands and asserts:

- each player has 13 unique IDs,
- the two hands share no card,
- the shared page DOM never contains the opponent's card IDs before the round result.

Hands travel only through the private `hand` message; a regression that moved them into the schema
would fail this test.

## 4. Load test (`pnpm load`)

`apps/server/scripts/load.ts` boots a throwaway server (or targets `LOAD_URL`) and drives real
clients through legal turns: drop a card, then pick from the closed deck, and show when the server
says the hand is low enough. It reports connection failures, rule errors, actions/second and
acknowledgement latency percentiles.

Recorded result (local, Apple Silicon, rules v3):

```
20 rooms x 6 players (120 clients) for 20s
actions: 7,680 (380.6/s)
ack p50 3 ms · p95 6 ms · p99 7 ms
connection failures: 0 · state errors: 0
```

CI runs a smaller profile (20 rooms x 3 players x 15s) to keep the job fast while still covering
concurrent rooms.

## 5. Live deployment smoke (`pnpm test:live`)

`tests/live/live.spec.ts` runs the browser flow against the deployed URLs, without starting a local
web or game server. It defaults to <https://least-count-sooty.vercel.app>; override the web URL with
`LIVE_WEB_URL` and the expected socket origin with `NEXT_PUBLIC_GAME_SERVER_URL`.

It checks:

- the home page reports **Table server online**;
- two browser contexts create and join one table;
- each player has 13 unique private cards, no shared IDs, and no opponent card IDs in the DOM;
- a drop and pick are accepted by the Fly server;
- the browser socket targets the configured server;
- there are zero console errors.

CORS is checked separately with `OPTIONS /matchmake/joinOrCreate/least_count`: the configured origin
is advertised, while a different `Origin` header is never echoed back.

## Manual smoke test

```bash
pnpm dev
# browser 1: http://localhost:3000 → Create table
# browser 2: open the invite link → Join
# ready both, choose a target, start
# drop then pick, drop a set, show when the hand allows it
# reload browser 2 mid-round → seat and hand are reclaimed
# add the site to the home screen → it opens standalone in landscape
```

## Screenshots

`pnpm screenshots` starts the app on separate ports (3500/2867) and captures the real interface at a
desktop viewport and a phone landscape viewport into `docs/screenshots/`. The spec asserts the
expected UI state (home, two-player lobby, 13-card hand, 26 revealed cards on the result) before each
capture, so a stale or blank screenshot fails the run. The images are committed so the README renders
on a clean checkout.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request: frozen install, `pnpm verify`,
Chromium install, `pnpm test:e2e`, and a 20-room load profile. Playwright traces, screenshots and
videos are uploaded when a job fails.
