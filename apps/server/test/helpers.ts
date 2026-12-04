import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

export interface RunningServer {
  url: string;
  stop: () => Promise<void>;
}

const SERVER_DIR = fileURLToPath(new URL("..", import.meta.url));

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function waitForExit(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", () => resolve());
  });
}

export async function startServer(env: Record<string, string>): Promise<RunningServer> {
  const port = await freePort();
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      ...env,
      PORT: String(port),
      NODE_ENV: "test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited during startup:\n${output}`);
    }
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) {
        return {
          url,
          stop: async () => {
            child.kill("SIGTERM");
            await Promise.race([
              waitForExit(child),
              new Promise((resolve) => setTimeout(resolve, 3_000)),
            ]);
            if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
          },
        };
      }
    } catch {
      // The listener is not up yet; retry until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  child.kill("SIGKILL");
  throw new Error(`Server did not become healthy in time:\n${output}`);
}

export function waitUntil(
  check: () => boolean,
  label: string,
  timeoutMs = 8_000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (check()) {
      resolve();
      return;
    }
    const started = Date.now();
    const interval = setInterval(() => {
      let ok = false;
      try {
        ok = check();
      } catch {
        ok = false;
      }
      if (ok) {
        cleanup();
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        cleanup();
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`));
      }
    }, 20);
    const cleanup = () => {
      clearInterval(interval);
    };
  });
}

export function waitForRoomEvent(
  room: { onMessage: (type: string, callback: (payload: unknown) => void) => () => void },
  type: string,
  timeoutMs = 8_000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`Timed out waiting for message "${type}"`));
    }, timeoutMs);
    const off = room.onMessage(type, (payload) => {
      clearTimeout(timer);
      off();
      resolve(payload);
    });
  });
}
