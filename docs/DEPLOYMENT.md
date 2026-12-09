# Deployment

The app has two deployables:

| Part          | Host            | Why                                                                 |
| ------------- | --------------- | ------------------------------------------------------------------- |
| `apps/web`    | Vercel          | Static/edge Next.js frontend, builds from the pnpm monorepo         |
| `apps/server` | Fly.io (Docker) | Stateful, long-lived Colyseus rooms and WebSockets need one process |

The server keeps rooms in memory. Run **one** machine; do not scale it horizontally without adding
a Colyseus Redis presence/driver so a room and its reconnects stay pinned to one process.

## Current production deployment

| Part    | URL                                    | Host   |
| ------- | -------------------------------------- | ------ |
| Web     | <https://least-count-sooty.vercel.app> | Vercel |
| Server  | <https://least-count.fly.dev/health>   | Fly.io |
| Fly app | `least-count`                          | Fly.io |

The deployed build was smoke-tested from a real browser: the home page reaches **Table server
online**, two browser contexts create/join the same table with a six-digit code, both receive 13
private cards, and a drop-then-pick turn is accepted by the Fly server with zero console errors. The
installed PWA opens standalone in landscape. See
[Testing](TESTING.md#live-deployment-smoke).

## 1. Deploy the game server to Fly.io

Prerequisites: a Fly.io account and `flyctl` (`brew install flyctl`, then `fly auth login`).

```bash
# From the repository root. The app name is in fly.toml.
fly apps create least-count      # already created for the live deployment
fly secrets set WEB_ORIGIN=https://least-count-sooty.vercel.app
fly deploy
```

The production CORS origin must be the exact Vercel production origin. Check it by sending an
`OPTIONS` preflight and confirming `access-control-allow-origin` echoes only that origin, never a
different one.

`fly.toml` builds the root `Dockerfile`, exposes port 8080, forces HTTPS and health-checks
`GET /health` every 30 seconds. The Docker image has been built and smoke-tested locally:

```bash
docker build -t least-count-server .
docker run --rm -p 8080:8080 -e WEB_ORIGIN=http://localhost:3000 least-count-server
curl http://localhost:8080/health
# {"ok":true,"service":"least-count-server","version":1,"uptimeSeconds":...}
```

Verify the deployed server:

```bash
curl https://least-count.fly.dev/health
fly logs --app least-count
fly status --app least-count
```

Notes:

- `WEB_ORIGIN` must be the exact browser origin (scheme + host, no trailing slash). A wildcard is
  accepted by the server but should only be used for local debugging.
- Fly's `auto_stop_machines = "suspend"` only stops a machine with no traffic. Open WebSockets keep
  it running, so a live match is not suspended mid-game. To avoid cold-start latency for the first
  player, set `min_machines_running = 1`.
- To change room timings or the default target, set Fly environment variables such as
  `TURN_TIMEOUT_MS`, `TURN_LIMIT_PER_PLAYER` or `TARGET_SCORE`; see the table in the README.

### Automated server deploy

`.github/workflows/deploy-server.yml` is a manual `workflow_dispatch` job. Add a repository secret
`FLY_API_TOKEN` (`fly tokens create deploy -a least-count`) and run the workflow with the app name.
It runs `flyctl deploy --remote-only`.

## 2. Deploy the web app to Vercel

The Vercel project is `least-count` with **Root Directory** `apps/web`. `apps/web/vercel.json`
installs and builds from the monorepo root, building `packages/engine` and `packages/protocol`
first. The production environment variable is:

| Name                          | Value                         |
| ----------------------------- | ----------------------------- |
| `NEXT_PUBLIC_GAME_SERVER_URL` | `https://least-count.fly.dev` |

It is read at build time, so rebuild after changing it.

The live build was deployed with the CLI:

```bash
pnpm dlx vercel link --yes --project least-count
pnpm dlx vercel pull --yes --environment=production
pnpm dlx vercel build --prod
pnpm dlx vercel deploy --prebuilt --prod
```

`vercel build` applies the project Root Directory and writes `.vercel/output`, which the prebuilt
deploy uploads without rebuilding in the cloud. Do not commit `.vercel/`; it is ignored.

To enable push-to-deploy, grant the Vercel GitHub app access to this repository, then run
`pnpm dlx vercel git connect` or import the repo in the Vercel dashboard. Until then, use the CLI
commands above.

Finally, set the Fly `WEB_ORIGIN` secret to the exact Vercel production origin:

```bash
fly secrets set WEB_ORIGIN=https://least-count-sooty.vercel.app --app least-count
```

Open the site, create a table, join from a second browser/phone on cellular data, and confirm the
connection status reads **Table server online**. The preflight check above must show only the Vercel
origin in `access-control-allow-origin`.

### Custom domains

Add the domain in Vercel, then update both sides:

```bash
fly secrets set WEB_ORIGIN=https://play.example.com
```

and set `NEXT_PUBLIC_GAME_SERVER_URL` to the server's custom domain before redeploying the web app.

## Environment reference

| Variable                      | Where        | Required | Purpose                             |
| ----------------------------- | ------------ | -------- | ----------------------------------- |
| `NEXT_PUBLIC_GAME_SERVER_URL` | Vercel build | yes      | Browser-facing game server origin   |
| `PORT`                        | Fly          | yes      | `8080` in the container             |
| `WEB_ORIGIN`                  | Fly secret   | yes      | Exact Vercel origin allowed by CORS |
| `TURN_TIMEOUT_MS`             | Fly          | no       | Default 45000                       |
| `BOT_TAKEOVER_MS`             | Fly          | no       | Default 60000                       |
| `BOT_MOVE_DELAY_MS`           | Fly          | no       | Default 900                         |
| `RECONNECT_SECONDS`           | Fly          | no       | Default 300                         |
| `ROUND_INTERMISSION_MS`       | Fly          | no       | Default 8000                        |
| `TURN_LIMIT_PER_PLAYER`       | Fly          | no       | Default 20                          |
| `TARGET_SCORE`                | Fly          | no       | Default 100                         |

## Preview deployments

The server accepts a single `WEB_ORIGIN`. Vercel preview URLs will not be able to connect unless you
either deploy a second game server for previews and point that preview environment's
`NEXT_PUBLIC_GAME_SERVER_URL` at it, or extend CORS to an allow-list. Production is intentionally
locked to one origin.

## Rollback

- **Web:** Vercel → Deployments → choose the previous deployment → Promote to Production.
- **Server:** `fly releases` then `fly releases rollback <version>`, or redeploy a known-good image:
  `fly deploy --image registry.fly.io/least-count:<tag>`.
- A server rollback drops live rooms; players must create/join again.
