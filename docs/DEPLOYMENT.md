# Deployment

The app has two deployables:

| Part          | Host            | Why                                                                 |
| ------------- | --------------- | ------------------------------------------------------------------- |
| `apps/web`    | Vercel          | Static/edge Next.js frontend, builds from the pnpm monorepo         |
| `apps/server` | Fly.io (Docker) | Stateful, long-lived Colyseus rooms and WebSockets need one process |

The server keeps rooms in memory. Run **one** machine; do not scale it horizontally without adding
a Colyseus Redis presence/driver so a room and its reconnects stay pinned to one process.

## 1. Deploy the game server to Fly.io

Prerequisites: a Fly.io account and `flyctl` (`brew install flyctl`, then `fly auth login`).

```bash
# From the repository root.
fly apps create least-count-server      # use a globally unique name, update fly.toml
fly secrets set WEB_ORIGIN=https://least-count.vercel.app
fly deploy
```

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
curl https://least-count-server.fly.dev/health
fly logs
fly status
```

Notes:

- `WEB_ORIGIN` must be the exact browser origin (scheme + host, no trailing slash). A wildcard is
  accepted by the server but should only be used for local debugging.
- Fly's `auto_stop_machines = "suspend"` only stops a machine with no traffic. Open WebSockets keep
  it running, so a live match is not suspended mid-game. To avoid cold-start latency for the first
  player, set `min_machines_running = 1`.
- To change room timings, set Fly environment variables such as `TURN_TIMEOUT_MS` or
  `ELIMINATION_THRESHOLD`; see the table in the README.

### Automated server deploy

`.github/workflows/deploy-server.yml` is a manual `workflow_dispatch` job. Add a repository secret
`FLY_API_TOKEN` (`fly tokens create deploy -a least-count-server`) and run the workflow with the app
name. It runs `flyctl deploy --remote-only`.

## 2. Deploy the web app to Vercel

1. Import the repository in Vercel.
2. Set **Root Directory** to `apps/web`. `apps/web/vercel.json` installs and builds from the
   monorepo root, building `packages/engine` and `packages/protocol` first.
3. Add the environment variable for the Production (and Preview, if desired) environment:

   | Name                          | Value                                |
   | ----------------------------- | ------------------------------------ |
   | `NEXT_PUBLIC_GAME_SERVER_URL` | `https://least-count-server.fly.dev` |

   It is read at build time, so redeploy after changing it.

4. Deploy. Vercel Git integration redeploys on every push to `main`.

Then close the loop: set the Fly `WEB_ORIGIN` secret to the final Vercel production URL and restart
the machine if needed:

```bash
fly secrets set WEB_ORIGIN=https://least-count.vercel.app
```

Open the site, create a table, join from a second browser/phone on cellular data, and confirm the
connection status reads **Table server online**.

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
| `ELIMINATION_THRESHOLD`       | Fly          | no       | Default 100                         |
| `TURN_LIMIT_PER_PLAYER`       | Fly          | no       | Default 12                          |
| `CALLER_PENALTY`              | Fly          | no       | Default 20                          |

## Preview deployments

The server accepts a single `WEB_ORIGIN`. Vercel preview URLs will not be able to connect unless you
either deploy a second game server for previews and point that preview environment's
`NEXT_PUBLIC_GAME_SERVER_URL` at it, or extend CORS to an allow-list. Production is intentionally
locked to one origin.

## Rollback

- **Web:** Vercel → Deployments → choose the previous deployment → Promote to Production.
- **Server:** `fly releases` then `fly releases rollback <version>`, or redeploy a known-good image:
  `fly deploy --image registry.fly.io/least-count-server:<tag>`.
- A server rollback drops live rooms; players must create/join again.
