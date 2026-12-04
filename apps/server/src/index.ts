import { Server } from "colyseus";

const port = Number(process.env.PORT ?? 2567);
const webOrigin = process.env.WEB_ORIGIN ?? "*";

const server = new Server({
  express: (app) => {
    app.use((req, res, next) => {
      res.setHeader("Access-Control-Allow-Origin", webOrigin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      if (req.method === "OPTIONS") {
        res.sendStatus(204);
        return;
      }
      next();
    });

    app.get("/health", (_req, res) => {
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
