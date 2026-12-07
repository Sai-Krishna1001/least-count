import { defineRoom, defineServer, matchMaker } from "colyseus";
import { ROOM_NAME } from "@least-count/protocol";
import { LeastCountRoom } from "./room.js";

const port = Number(process.env.PORT ?? 2567);
const webOrigin = process.env.WEB_ORIGIN ?? "*";
const allowAnyOrigin = webOrigin === "*";

// Colyseus reflects the request origin by default. When a production origin is
// configured, replace its matchmaking CORS headers so only that origin is
// allowed. Leave the permissive default in place for local development.
if (!allowAnyOrigin) {
  const baseHeaders = {
    "Access-Control-Allow-Headers": "Origin, X-Requested-With, Content-Type, Accept, Authorization",
    "Access-Control-Allow-Methods": "GET,HEAD,PUT,PATCH,POST,DELETE",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "2592000",
    Vary: "Origin",
  };

  // Never echo the request origin: always advertise the configured origin, so
  // a browser on any other origin fails the CORS check.
  matchMaker.controller.getCorsHeaders = () => ({
    ...baseHeaders,
    "Access-Control-Allow-Origin": webOrigin,
  });
}

const server = defineServer({
  rooms: {
    [ROOM_NAME]: defineRoom(LeastCountRoom),
  },
  express: (app) => {
    app.use(
      (
        req: { method: string },
        res: { setHeader(name: string, value: string): void; sendStatus(code: number): void },
        next: () => void,
      ) => {
        res.setHeader("Access-Control-Allow-Origin", allowAnyOrigin ? "*" : webOrigin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        if (req.method === "OPTIONS") {
          res.sendStatus(204);
          return;
        }
        next();
      },
    );

    app.get("/health", (_req: unknown, res: { json(body: unknown): void }) => {
      res.json({
        ok: true,
        service: "least-count-server",
        version: 1,
        uptimeSeconds: Math.floor(process.uptime()),
      });
    });
  },
});

await server.listen(port);
console.log(`Least Count server listening on port ${port}`);
