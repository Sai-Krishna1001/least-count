# syntax=docker/dockerfile:1.7

# Build the authoritative Colyseus server and its workspace packages, then
# produce a production-only deployment directory with pnpm deploy.
FROM node:22-alpine AS build
# git is required by pnpm deploy to resolve Colyseus' optional git dependency.
RUN apk add --no-cache git \
  && corepack enable
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/engine/package.json packages/engine/package.json
COPY packages/protocol/package.json packages/protocol/package.json
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build:packages \
  && pnpm --filter @least-count/server build \
  && pnpm --filter @least-count/server deploy --prod --legacy /app

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app
COPY --from=build /app ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
CMD ["node", "dist/index.js"]
