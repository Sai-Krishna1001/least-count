import { randomInt, randomUUID } from "node:crypto";
import { Room, matchMaker, type Client } from "colyseus";
import {
  SHOW_MAX_TOTAL,
  applyAction,
  autoTurn,
  beginNextRound,
  createMatch,
  handTotal,
  playerById,
  turnPlayer,
  type GameAction,
  type GameEvent,
  type GameOptions,
  type GameState,
  type ReplayStep,
} from "@least-count/engine";
import {
  ActionMessageSchema,
  JoinOptionsSchema,
  LeastCountState,
  PlayerState,
  ReadyMessageSchema,
  ROOM_NAME,
  STATE_VERSION,
  StartMessageSchema,
  type ErrorCode,
  type PublicRoundResult,
  type TargetScore,
} from "@least-count/protocol";
import { serverConfig } from "./config.js";

type Timer = { clear(): void };

const TURN_LIMIT_PER_PLAYER = serverConfig.turnLimitPerPlayer;

/**
 * Six-digit table codes are reserved in-process before the room is inserted
 * into the matchmaker driver. Reserving first means two rooms can never race
 * to the same code, and a restarted process reuses codes only once the driver
 * has released the old room.
 */
const RESERVED_ROOM_CODES = new Set<string>();
const ROOM_CODE_ATTEMPTS = 500;

function reserveRoomCode(): string {
  for (let attempt = 0; attempt < ROOM_CODE_ATTEMPTS; attempt++) {
    const code = String(randomInt(100_000, 1_000_000));
    if (RESERVED_ROOM_CODES.has(code) || matchMaker.driver.has(code)) continue;
    RESERVED_ROOM_CODES.add(code);
    return code;
  }
  throw new Error("Could not allocate a six-digit table code");
}

function isTargetScore(value: number): value is TargetScore {
  return value === 100 || value === 150 || value === 200;
}

export class LeastCountRoom extends Room<{ state: LeastCountState }> {
  private game: GameState | null = null;
  private targetScore: TargetScore = isTargetScore(serverConfig.defaultTargetScore)
    ? (serverConfig.defaultTargetScore as TargetScore)
    : 100;
  private actionLog: ReplayStep[] = [];
  private turnTimer: Timer | null = null;
  private intermissionTimer: Timer | null = null;
  private serverTimeTimer: Timer | null = null;
  private botTimers = new Map<string, Timer>();

  override onCreate(): void {
    // Keep a restored six-digit code, otherwise allocate a fresh one before the
    // matchmaker stores this room under its id.
    if (!/^\d{6}$/.test(this.roomId)) {
      this.roomId = reserveRoomCode();
    }
    this.maxClients = 6;
    this.patchRate = 50;

    this.state = new LeastCountState();
    this.resetPublicState();

    this.onMessage("ready", (client, message) => this.handleReady(client, message));
    this.onMessage("start", (client, message) => {
      void this.handleStart(client, message);
    });
    this.onMessage("action", (client, message) => this.handleAction(client, message));

    this.serverTimeTimer = this.clock.setInterval(() => {
      this.state.serverTime = Date.now();
    }, 1_000);
  }

  override onJoin(client: Client, options: unknown): void {
    const parsed = JoinOptionsSchema.safeParse(options);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Enter a name to join");
    }
    if (this.state.phase !== "lobby") {
      throw new Error("This match has already started. Ask the host for a new table.");
    }
    if (this.state.players.has(client.sessionId)) {
      throw new Error("This player is already seated");
    }
    if (this.state.players.size >= 6) {
      throw new Error("This table is full");
    }

    const player = new PlayerState();
    player.id = client.sessionId;
    player.name = parsed.data.name;
    player.seat = this.nextSeat();
    player.score = 0;
    player.connected = true;
    player.ready = false;
    player.host = false;
    player.eliminated = false;
    player.bot = false;
    player.cardCount = 0;
    player.roundPoints = 0;

    this.state.players.set(player.id, player);
    if (!this.state.hostId) {
      this.assignHost(player.id);
    }

    this.updateLobbyStatus();
    this.sendWelcome(client);
    this.broadcast("notice", { level: "info", message: `${player.name} joined the table.` });
    console.info(`[least-count] ${player.name} (${client.sessionId}) joined ${this.roomId}`);
  }

  override onDrop(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = false;

    if (this.state.phase === "lobby") {
      // The lobby has no reconnect window: onLeave removes the seat immediately.
      return;
    }

    this.broadcast("notice", {
      level: "warn",
      message: `${player.name} lost connection and is reconnecting…`,
    });

    if (!this.botTimers.has(player.id)) {
      const timer = this.clock.setTimeout(() => {
        this.botTimers.delete(player.id);
        this.takeOverWithBot(player.id);
      }, serverConfig.botTakeoverMs);
      this.botTimers.set(player.id, timer);
    }

    try {
      this.allowReconnection(client, serverConfig.reconnectSeconds);
    } catch (error) {
      console.warn(`[least-count] allowReconnection failed for ${player.id}`, error);
    }
  }

  override onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) {
      client.leave();
      return;
    }

    const timer = this.botTimers.get(player.id);
    if (timer) {
      timer.clear();
      this.botTimers.delete(player.id);
    }

    player.connected = true;
    const wasBot = player.bot;
    player.bot = false;

    this.sendWelcome(client);
    this.broadcastHands([]);
    this.broadcast("notice", {
      level: "success",
      message: wasBot
        ? `${player.name} reconnected and took back their seat.`
        : `${player.name} reconnected.`,
    });

    // Keep an already-running turn clock instead of restarting it, otherwise a
    // player could extend their deadline indefinitely by reconnecting.
    if (
      this.game?.phase === "playing" &&
      turnPlayer(this.game)?.id === player.id &&
      !this.turnTimer
    ) {
      this.armTurn();
    }
  }

  override onLeave(client: Client, code?: number): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    const timer = this.botTimers.get(player.id);
    if (timer) {
      timer.clear();
      this.botTimers.delete(player.id);
    }

    player.connected = false;

    if (this.state.phase === "lobby") {
      this.state.players.delete(player.id);
      this.reassignHost();
      this.updateLobbyStatus();
      this.broadcast("notice", { level: "info", message: `${player.name} left the table.` });
      return;
    }

    if (!player.bot) {
      player.bot = true;
      this.broadcast("notice", {
        level: "warn",
        message: `${player.name} left; a bot will finish their seat.`,
      });
      if (this.game?.phase === "playing" && turnPlayer(this.game)?.id === player.id) {
        this.armTurn();
      }
    }

    console.info(`[least-count] ${player.name} left ${this.roomId} (code ${code ?? "none"})`);
  }

  override onDispose(): void {
    this.clearTurnTimer();
    RESERVED_ROOM_CODES.delete(this.roomId);
    if (this.intermissionTimer) {
      this.intermissionTimer.clear();
      this.intermissionTimer = null;
    }
    if (this.serverTimeTimer) {
      this.serverTimeTimer.clear();
      this.serverTimeTimer = null;
    }
    for (const timer of this.botTimers.values()) timer.clear();
    this.botTimers.clear();
  }

  private resetPublicState(): void {
    const state = this.state;
    state.phase = "lobby";
    state.rulesVersion = STATE_VERSION;
    state.round = 0;
    state.dealerSeat = -1;
    state.turnSeat = -1;
    state.turnStage = "drop";
    state.turnDeadline = 0;
    state.serverTime = Date.now();
    state.turnLimit = 0;
    state.turnsTaken = 0;
    state.drawCount = 0;
    state.discardCount = 0;
    state.topDiscard = "";
    state.pendingDrop.splice(0, state.pendingDrop.length);
    state.targetScore = this.targetScore;
    state.jokerOnTop = false;
    state.shownBy = "";
    state.winnerId = "";
    state.hostId = "";
    state.seed = "";
    state.lastRound = "";
    state.status = "Waiting for players.";
  }

  private nextSeat(): number {
    const used = new Set<number>();
    for (const player of this.state.players.values()) used.add(player.seat);
    for (let seat = 0; seat < 6; seat++) {
      if (!used.has(seat)) return seat;
    }
    return this.state.players.size;
  }

  private assignHost(playerId: string): void {
    this.state.hostId = playerId;
    for (const player of this.state.players.values()) {
      player.host = player.id === playerId;
    }
  }

  private reassignHost(): void {
    const connected = [...this.state.players.values()]
      .filter((player) => player.connected)
      .sort((a, b) => a.seat - b.seat);
    if (connected.length === 0) {
      this.state.hostId = "";
      return;
    }
    this.assignHost(connected[0]!.id);
  }

  private updateLobbyStatus(): void {
    if (this.state.phase !== "lobby") return;
    const connected = [...this.state.players.values()].filter((player) => player.connected);
    if (connected.length < 2) {
      this.state.status = "Waiting for at least one more player.";
      return;
    }
    const ready = connected.filter((player) => player.ready).length;
    this.state.status =
      ready === connected.length
        ? "Everyone is ready. The host can start the match."
        : `${ready} of ${connected.length} players ready.`;
  }

  private sendWelcome(client: Client): void {
    client.send("welcome", { playerId: client.sessionId, hostId: this.state.hostId });
  }

  private sendError(client: Client, code: ErrorCode, message: string): void {
    client.send("error", { code, message });
  }

  private handleReady(client: Client, message: unknown): void {
    if (this.state.phase !== "lobby") {
      this.sendError(client, "MATCH_STARTED", "The match has already started");
      return;
    }
    const player = this.state.players.get(client.sessionId);
    if (!player) {
      this.sendError(client, "INVALID_MESSAGE", "You are not seated at this table");
      return;
    }
    const parsed = ReadyMessageSchema.safeParse(message);
    if (!parsed.success) {
      this.sendError(client, "INVALID_MESSAGE", "Ready message must include a boolean");
      return;
    }
    player.ready = parsed.data.ready;
    this.updateLobbyStatus();
  }

  private async handleStart(client: Client, message: unknown): Promise<void> {
    if (this.state.phase !== "lobby") {
      this.sendError(client, "MATCH_STARTED", "The match has already started");
      return;
    }
    if (this.state.hostId !== client.sessionId) {
      this.sendError(client, "NOT_HOST", "Only the host can start the match");
      return;
    }

    const parsed = StartMessageSchema.safeParse(message ?? {});
    if (!parsed.success) {
      this.sendError(client, "INVALID_MESSAGE", "Choose a target of 100, 150 or 200");
      return;
    }
    const requestedTarget = parsed.data.targetScore;
    if (requestedTarget !== undefined) {
      this.targetScore = requestedTarget;
      this.state.targetScore = requestedTarget;
    }

    const players = [...this.state.players.values()]
      .filter((player) => player.connected)
      .sort((a, b) => a.seat - b.seat);

    if (players.length < 2) {
      this.sendError(client, "NOT_ENOUGH_PLAYERS", "At least two players are required");
      return;
    }
    if (players.length > 6) {
      this.sendError(client, "TOO_MANY_PLAYERS", "At most six players can play");
      return;
    }
    if (players.some((player) => !player.ready)) {
      this.sendError(client, "NOT_READY", "Every player must be ready before the match starts");
      return;
    }

    // Compact seats so the engine and UI agree on turn order.
    for (const [index, player] of players.entries()) {
      player.seat = index;
      player.score = 0;
      player.eliminated = false;
      player.bot = false;
      player.connected = true;
      player.cardCount = 0;
      player.roundPoints = 0;
    }
    for (const [id, player] of this.state.players) {
      if (!players.includes(player)) this.state.players.delete(id);
    }

    const seed = randomUUID();
    const options: GameOptions = {
      targetScore: this.targetScore,
      turnLimitPerPlayer: TURN_LIMIT_PER_PLAYER,
    };
    const match = createMatch(
      seed,
      players.map((player) => ({ id: player.id, name: player.name })),
      options,
    );
    this.game = match.state;
    this.actionLog = [];

    this.syncPublicState();
    this.broadcastHands(match.events);
    this.broadcast("notice", { level: "success", message: "The match has started." });
    await this.lock();
    this.armTurn();
    console.info(
      `[least-count] match started in ${this.roomId} with ${players.length} players ` +
        `(target ${this.targetScore}, seed ${seed})`,
    );
  }

  private handleAction(client: Client, message: unknown): void {
    if (!this.game || this.state.phase !== "playing") {
      this.sendError(client, "RULE_VIOLATION", "There is no round in play");
      return;
    }
    const player = this.state.players.get(client.sessionId);
    if (!player) {
      this.sendError(client, "INVALID_MESSAGE", "You are not seated at this table");
      return;
    }
    const parsed = ActionMessageSchema.safeParse(message);
    if (!parsed.success) {
      this.sendError(client, "INVALID_MESSAGE", "That action is not valid");
      return;
    }

    let action: GameAction;
    if (parsed.data.type === "drop") {
      action = { type: "drop", playerId: player.id, cardIds: parsed.data.cardIds };
    } else if (parsed.data.type === "pick") {
      action = { type: "pick", playerId: player.id, source: parsed.data.source };
    } else {
      action = { type: "show", playerId: player.id };
    }

    try {
      const result = applyAction(this.game, action);
      this.actionLog.push(action);
      this.applyEngineResult(result.state, result.events);
    } catch (error) {
      this.sendError(
        client,
        "RULE_VIOLATION",
        error instanceof Error ? error.message : "That move is not allowed",
      );
    }
  }

  private takeOverWithBot(playerId: string): void {
    const player = this.state.players.get(playerId);
    if (!player || player.connected || player.bot) return;
    player.bot = true;
    this.broadcast("notice", {
      level: "warn",
      message: `${player.name} has been away for a minute; a bot is playing their seat.`,
    });
    if (this.game?.phase === "playing" && turnPlayer(this.game)?.id === playerId) {
      this.armTurn();
    }
  }

  private clearTurnTimer(): void {
    if (this.turnTimer) {
      this.turnTimer.clear();
      this.turnTimer = null;
    }
    this.state.turnDeadline = 0;
  }

  /**
   * Arm the clock for the player whose turn it is. A connected human gets the
   * full turn timeout; a bot seat moves after a short, visible delay.
   */
  private armTurn(): void {
    this.clearTurnTimer();
    if (!this.game || this.game.phase !== "playing") return;
    const current = turnPlayer(this.game);
    if (!current) return;
    const publicPlayer = this.state.players.get(current.id);
    const isBot = publicPlayer?.bot === true;
    const delay = isBot ? serverConfig.botMoveDelayMs : serverConfig.turnTimeoutMs;

    this.state.turnDeadline = Date.now() + delay;
    this.turnTimer = this.clock.setTimeout(() => {
      this.turnTimer = null;
      this.playTimedTurn(current.id, isBot);
    }, delay);
  }

  private playTimedTurn(playerId: string, wasBot: boolean): void {
    if (!this.game || this.game.phase !== "playing") return;
    const current = turnPlayer(this.game);
    if (!current || current.id !== playerId) return;

    try {
      const result = autoTurn(this.game, playerId);
      this.actionLog.push({ type: "auto", playerId });
      this.broadcast("notice", {
        level: "warn",
        message: wasBot
          ? `${current.name}'s bot played their turn.`
          : `${current.name} ran out of time; the server played their turn.`,
      });
      this.applyEngineResult(result.state, result.events);
    } catch (error) {
      console.error(`[least-count] automatic turn failed for ${playerId}`, error);
      // Never leave the table stuck: retry once on the next tick.
      this.clock.setTimeout(() => this.armTurn(), 1_000);
    }
  }

  private applyEngineResult(next: GameState, events: GameEvent[]): void {
    this.game = next;
    this.syncPublicState();
    this.broadcastHands(events);
    this.announce(events);

    const matchEnded = events.some((event) => event.type === "match_ended");
    const roundEnded = events.some((event) => event.type === "round_ended");

    if (matchEnded) {
      this.finishMatch();
      return;
    }
    if (roundEnded) {
      this.scheduleNextRound();
      return;
    }
    if (this.game.phase === "playing" && events.some((event) => event.type === "turn_started")) {
      this.armTurn();
    }
  }

  private syncPublicState(): void {
    const game = this.game;
    if (!game) return;
    const state = this.state;

    state.phase = game.phase;
    state.round = game.round;
    state.dealerSeat = game.dealerSeat;
    state.turnSeat = game.turnSeat;
    state.turnStage = game.turnStage;
    state.turnLimit = game.turnLimit;
    state.turnsTaken = game.turnsTaken;
    state.drawCount = game.drawPile.length;
    state.discardCount = game.discardPile.length;
    state.topDiscard = game.discardPile[game.discardPile.length - 1] ?? "";
    state.pendingDrop.splice(0, state.pendingDrop.length, ...game.pendingDrop);
    state.targetScore = game.config.targetScore;
    state.jokerOnTop = game.jokerOnTop;
    state.shownBy = game.showerId ?? "";
    state.winnerId = game.winnerId ?? "";
    state.seed = game.phase === "match_end" ? game.seed : "";

    const result = game.roundResult;
    state.lastRound = result ? JSON.stringify(result) : "";

    for (const publicPlayer of state.players.values()) {
      const enginePlayer = playerById(game, publicPlayer.id);
      if (!enginePlayer) continue;
      publicPlayer.score = enginePlayer.score;
      publicPlayer.eliminated = enginePlayer.eliminated;
      publicPlayer.cardCount = game.hands[publicPlayer.id]?.length ?? 0;
      publicPlayer.roundPoints = result?.roundPoints[publicPlayer.id] ?? 0;
    }

    state.status = this.statusText(game, result);
  }

  private statusText(game: GameState, result: PublicRoundResult | null): string {
    if (game.phase === "match_end") {
      const winner = game.winnerId ? playerById(game, game.winnerId) : undefined;
      return winner ? `${winner.name} wins the match.` : "The match is over.";
    }
    if (game.phase === "round_end" && result) {
      if (result.reason === "show" && result.showerId) {
        const shower = playerById(game, result.showerId);
        const name = shower?.name ?? "The player";
        return result.showValid
          ? `${name} showed with the lowest hand and won the round.`
          : `${name} showed but was beaten; the penalty is the highest hand.`;
      }
      return `Round ${result.round} ended at the turn limit.`;
    }
    const current = turnPlayer(game);
    if (!current) return "In play.";
    const isBot = this.state.players.get(current.id)?.bot === true;
    return isBot ? `${current.name} (bot) is playing.` : `${current.name}'s turn.`;
  }

  private broadcastHands(events: GameEvent[]): void {
    if (!this.game) return;
    const game = this.game;
    const pickedBy = new Map<string, string>();
    for (const event of events) {
      if (event.type === "picked" && event.cardId) pickedBy.set(event.playerId, event.cardId);
    }

    const current = turnPlayer(game);
    const playing = game.phase === "playing";

    for (const client of this.clients) {
      const player = this.state.players.get(client.sessionId);
      if (!player) continue;
      const cards = [...(game.hands[player.id] ?? [])];
      const isTurn = playing && current?.id === player.id;
      const mustPick = isTurn && game.turnStage === "pick";
      const mayDrop = isTurn && game.turnStage === "drop";
      client.send("hand", {
        cards,
        total: handTotal(cards),
        pickedCardId: pickedBy.get(player.id) ?? null,
        pendingDrop: isTurn ? [...game.pendingDrop] : [],
        mustPick,
        canShow: mayDrop && handTotal(cards) <= SHOW_MAX_TOTAL,
      });
    }
  }

  private announce(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === "shown") {
        const player = this.state.players.get(event.playerId);
        if (player) {
          this.broadcast("notice", {
            level: event.valid ? "success" : "warn",
            message: event.valid
              ? `${player.name} showed ${event.total} and claimed the round.`
              : `${player.name} showed ${event.total} but was beaten.`,
          });
        }
      } else if (event.type === "dropped") {
        const player = this.state.players.get(event.playerId);
        if (player) {
          this.broadcast("notice", {
            level: "info",
            message: event.pickRequired
              ? `${player.name} dropped ${event.cardIds.length} card${event.cardIds.length === 1 ? "" : "s"}.`
              : `${player.name} dropped ${event.cardIds.length} matching cards and ends the turn.`,
          });
        }
      } else if (event.type === "player_eliminated") {
        const player = this.state.players.get(event.playerId);
        if (player) {
          this.broadcast("notice", {
            level: "warn",
            message: `${player.name} reached the target and is out of the match.`,
          });
        }
      } else if (event.type === "match_ended") {
        const player = this.state.players.get(event.winnerId);
        if (player) {
          this.broadcast("notice", {
            level: "success",
            message: `${player.name} wins the match!`,
          });
        }
      }
    }
  }

  private scheduleNextRound(): void {
    this.clearTurnTimer();
    if (this.intermissionTimer || !this.game) return;
    if (this.game.phase !== "round_end") return;
    const seconds = Math.ceil(serverConfig.roundIntermissionMs / 1_000);
    this.state.status = `Round ${this.game.round} complete. Next round in ${seconds}s.`;
    // Reuse the public deadline field for the intermission countdown so clients
    // can render a live timer without a second clock field.
    this.state.turnDeadline = Date.now() + serverConfig.roundIntermissionMs;
    this.intermissionTimer = this.clock.setTimeout(() => {
      this.intermissionTimer = null;
      this.startNextRound();
    }, serverConfig.roundIntermissionMs);
  }

  private startNextRound(): void {
    if (!this.game || this.game.phase !== "round_end") return;
    try {
      const result = beginNextRound(this.game);
      this.actionLog.push({ type: "next_round" });
      this.applyEngineResult(result.state, result.events);
    } catch (error) {
      console.error("[least-count] failed to begin the next round", error);
    }
  }

  private finishMatch(): void {
    this.clearTurnTimer();
    if (this.intermissionTimer) {
      this.intermissionTimer.clear();
      this.intermissionTimer = null;
    }
    for (const timer of this.botTimers.values()) timer.clear();
    this.botTimers.clear();
    this.state.turnDeadline = 0;
    if (!this.game) return;
    this.state.seed = this.game.seed;
    console.info(
      `[least-count] match finished in ${this.roomId}: winner=${this.game.winnerId ?? "none"} ` +
        `rounds=${this.game.round} steps=${this.actionLog.length} seed=${this.game.seed}`,
    );
  }
}

export const roomName = ROOM_NAME;
