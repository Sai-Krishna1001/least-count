import { defineRoom, defineServer } from "colyseus";
import { ROOM_NAME } from "@least-count/protocol";
import { LeastCountRoom } from "./room.js";

const port = Number(process.env.PORT ?? 2567);
const webOrigin = process.env.WEB_ORIGIN ?? "*";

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
        res.setHeader("Access-Control-Allow-Origin", webOrigin);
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
