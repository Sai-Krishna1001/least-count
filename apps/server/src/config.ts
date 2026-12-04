function readInt(name: string, fallback: number, min: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    console.warn(
      `[least-count] ignoring invalid ${name}=${JSON.stringify(raw)}; using ${fallback}`,
    );
    return fallback;
  }
  return value;
}

export const serverConfig = Object.freeze({
  turnTimeoutMs: readInt("TURN_TIMEOUT_MS", 45_000, 500),
  botTakeoverMs: readInt("BOT_TAKEOVER_MS", 60_000, 500),
  botMoveDelayMs: readInt("BOT_MOVE_DELAY_MS", 900, 0),
  reconnectSeconds: readInt("RECONNECT_SECONDS", 300, 1),
  roundIntermissionMs: readInt("ROUND_INTERMISSION_MS", 8_000, 0),
  eliminationThreshold: readInt("ELIMINATION_THRESHOLD", 100, 1),
  turnLimitPerPlayer: readInt("TURN_LIMIT_PER_PLAYER", 12, 1),
  callerPenalty: readInt("CALLER_PENALTY", 20, 0),
});
