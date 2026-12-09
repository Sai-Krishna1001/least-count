# Runbook

Operational guide for the deployed app. Paths assume the repository root.

## Service map

| Component   | Where                 | Health signal                           |
| ----------- | --------------------- | --------------------------------------- |
| Web         | Vercel                | Vercel deployment status + `GET /`      |
| Game server | Fly.io                | `GET https://<server>/health` every 30s |
| Rooms       | In the server process | Colyseus room lifecycle, server logs    |

There is no external paging or APM integration in this build. Fly health checks and Vercel
deployment status are the availability signals; the CI workflow is the regression gate.

## Daily checks

```bash
curl -fsS https://<server-host>/health
fly status -a <app>
fly logs -a <app> | tail -50
```

Healthy server response:

```json
{ "ok": true, "service": "least-count-server", "version": 1, "uptimeSeconds": 1234 }
```

## Deploy

See [DEPLOYMENT.md](DEPLOYMENT.md). Short version:

```bash
fly deploy --app least-count      # server
# web (the Vercel project is deployed via CLI until Git integration is connected)
pnpm dlx vercel pull --yes --environment=production
pnpm dlx vercel build --prod
pnpm dlx vercel deploy --prebuilt --prod
```

Once the Vercel GitHub app has access to the repository, `vercel git connect` enables push-to-deploy;
see [Deployment](DEPLOYMENT.md#2-deploy-the-web-app-to-vercel).

After any deploy, verify a real round: create a table, join from a second device, ready both, choose
a target, start, drop then pick, drop a set where possible, and show when the hand is low enough.
Confirm the result and the next round. `pnpm test:live` automates the public deployment smoke
(connection, six-digit code, 13-card private hands, and one authoritative turn).

## Triage

### "Table server offline" in the UI

1. `curl -i https://<server-host>/health` — if it fails, check `fly status` and `fly logs`.
2. Restart with `fly apps restart <app>` if the process is wedged.
3. If CORS is the cause, the browser console shows `blocked by CORS policy`. Confirm Fly's
   `WEB_ORIGIN` secret exactly matches the page origin (scheme, host, no trailing slash):
   `fly secrets list`, then `fly secrets set WEB_ORIGIN=https://...`.
4. If the web app was built with the wrong server URL, set `NEXT_PUBLIC_GAME_SERVER_URL` in Vercel
   and redeploy — it is baked in at build time.

### Players cannot join a room

- **Room not found:** the server restarted, or the code belongs to a different server. Reload the
  home page and create a new table.
- **Lobby full:** 6 seats maximum.
- **Match already started:** rooms lock at match start by design. Only reconnecting players can
  re-enter.
- **Join fails only on a Vercel preview URL:** the server allows one origin. Use the production URL
  or deploy a preview server (see DEPLOYMENT.md).

### A player is stuck / the timer does not move

The server auto-plays after `TURN_TIMEOUT_MS` (45s). Check the room's public `turnDeadline` in the
UI countdown. If it is frozen:

1. Confirm the server clock is running: the public server-time tick updates the countdown.
2. Check logs for uncaught errors around the room id.
3. Restarting the server drops all rooms — players must create/join again. Do this only if the
   process is unhealthy.

### Reconnect loop or "Away" seat

- Automatic reconnect retries with backoff. A seat stays reserved for `RECONNECT_SECONDS` (300s).
- After `BOT_TAKEOVER_MS` (60s) disconnected, the bot plays the seat; the human still reclaims it on
  reconnect within the window.
- A full page reload reclaims the seat through the stored reconnection token. Clearing site data or
  using a different browser creates a new session and cannot reclaim the old seat.
- If a player explicitly leaves mid-match, the bot keeps the seat for the rest of the match by
  design.

### High latency or slow actions

- Check ack percentiles with the load harness against the deployed server:
  `LOAD_URL=https://<server-host> LOAD_ROOMS=5 LOAD_PLAYERS=6 LOAD_SECONDS=15 pnpm load`
- The single-process baseline is ~380 actions/s at 20 rooms × 6 players with p99 5 ms locally.
  Network distance to the Fly region dominates real-world latency; pick a region near players.
- Do not run multiple Fly machines without a Colyseus Redis driver. Rooms are pinned to the process
  that created them, and a second machine would not find them.

### A room's result looks wrong

- The match seed is shown on the result screen and logged with the match end.
- Rules are defined in [RULES.md](RULES.md), including the explicit decisions table.
- Re-run the deterministic engine suite (`pnpm --filter @least-count/engine test`) and, if needed,
  replay the seed and action log in a test to compare state.

### Suspected hand leak

1. Treat it as a release blocker.
2. Confirm the leak is not the intentional reveal on the round-result screen.
3. Check that `hand` is only sent via `client.send("hand", ...)` and never added to
   `LeastCountState`. The desktop e2e "leaking hands" test fails if another player's card IDs appear
   in the shared DOM before the result.
4. Roll back the server (`fly releases rollback`) and web deployment, then investigate.

### Server restart / crash

All rooms are in memory and are lost. Players see the connection drop; the client retries but the
room no longer exists, so they must create/join a new table. This is expected for a single-process
in-memory design. Check `fly logs` for the crash cause before redeploying.

## Capacity and scaling

- Target one Fly machine, 512 MB shared CPU, for this build.
- CI load profile: 20 rooms × 3 players × 15s.
- Local verified profile: 20 rooms × 6 players (120 clients), 7,680 actions, p99 5 ms, zero rule
  errors.
- To scale beyond one process, add `@colyseus/redis-driver` + `@colyseus/redis-presence`, configure
  a Redis instance, and only then increase machine count. Reconnection tokens must resolve to the
  machine that owns the room.

## Secrets and access

- `FLY_API_TOKEN` — GitHub Actions secret for the manual server deploy workflow.
- `WEB_ORIGIN` — Fly secret, not committed.
- `NEXT_PUBLIC_GAME_SERVER_URL` — Vercel project env, not secret but environment-specific.
- Never commit `.env` files. `.env.example` is the template.

## Rollback checklist

1. Promote the previous Vercel deployment.
2. `fly releases` → `fly releases rollback <version>` for the server.
3. Verify `/health`, then create/join/start a smoke-test round.
4. Post the incident note with the time, affected rooms, seed(s) if scoring was involved, and the
   rollback versions.
