"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import {
  LeastCountState,
  ROOM_NAME,
  parseJson,
  type ErrorMessage,
  type HandMessage,
  type LeastCountState as LeastCountStateType,
  type NoticeLevel,
  type NoticeMessage,
  type PublicRoundResult,
  type WelcomeMessage,
} from "@least-count/protocol";

export const SERVER_URL = process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? "http://localhost:2567";
const NAME_STORAGE_KEY = "least-count:name";
const SOUND_STORAGE_KEY = "least-count:sound";
const RECONNECTION_STORAGE_KEY = "least-count:reconnection";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "reconnecting" | "offline";

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  score: number;
  connected: boolean;
  ready: boolean;
  host: boolean;
  eliminated: boolean;
  bot: boolean;
  cardCount: number;
  roundPoints: number;
}

export interface GameSnapshot {
  phase: string;
  rulesVersion: number;
  round: number;
  dealerSeat: number;
  turnSeat: number;
  turnStage: string;
  turnDeadline: number;
  serverTime: number;
  turnLimit: number;
  turnsTaken: number;
  drawCount: number;
  discardCount: number;
  topDiscard: string;
  targetScore: number;
  jokerOnTop: boolean;
  shownBy: string;
  winnerId: string;
  hostId: string;
  seed: string;
  status: string;
  lastRound: PublicRoundResult | null;
  players: PublicPlayer[];
}

export interface Notice {
  id: number;
  level: NoticeLevel;
  message: string;
  at: number;
}

type GameRoom = Room<unknown, LeastCountStateType>;

function readSnapshot(state: LeastCountStateType): GameSnapshot {
  return {
    phase: state.phase,
    rulesVersion: state.rulesVersion,
    round: state.round,
    dealerSeat: state.dealerSeat,
    turnSeat: state.turnSeat,
    turnStage: state.turnStage,
    turnDeadline: state.turnDeadline,
    serverTime: state.serverTime,
    turnLimit: state.turnLimit,
    turnsTaken: state.turnsTaken,
    drawCount: state.drawCount,
    discardCount: state.discardCount,
    topDiscard: state.topDiscard,
    targetScore: state.targetScore,
    jokerOnTop: state.jokerOnTop,
    shownBy: state.shownBy,
    winnerId: state.winnerId,
    hostId: state.hostId,
    seed: state.seed,
    status: state.status,
    lastRound: parseJson<PublicRoundResult | null>(state.lastRound, null),
    players: [...state.players.values()]
      .map((player) => ({
        id: player.id,
        name: player.name,
        seat: player.seat,
        score: player.score,
        connected: player.connected,
        ready: player.ready,
        host: player.host,
        eliminated: player.eliminated,
        bot: player.bot,
        cardCount: player.cardCount,
        roundPoints: player.roundPoints,
      }))
      .sort((a, b) => a.seat - b.seat),
  };
}

function messageFromError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Please try again.";
  const message = error.message.replace(/^MatchMakeError:\s*/i, "").trim();
  if (/locked/i.test(message)) return "That table has already started.";
  if (/no rooms found|not found|invalid room/i.test(message)) {
    return "No table with that code is open. Check the code and try again.";
  }
  return message || "Could not reach the table server.";
}

export function readStoredName(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function readStoredSound(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function storeSound(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Sound is a preference, not a requirement.
  }
}

function roomCodeFromLocation(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("room")?.trim() ?? "";
}

function readStoredReconnection(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(RECONNECTION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeReconnection(token: string | undefined): void {
  if (typeof window === "undefined" || !token) return;
  try {
    window.sessionStorage.setItem(RECONNECTION_STORAGE_KEY, token);
  } catch {
    // Reconnection is best-effort; storage can be unavailable in private mode.
  }
}

function clearStoredReconnection(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(RECONNECTION_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

export { roomCodeFromLocation };

export function useGame() {
  const sdkRef = useRef<ColyseusSDK | null>(null);
  const roomRef = useRef<GameRoom | null>(null);
  const detachRef = useRef<(() => void) | null>(null);
  const leavingRef = useRef(false);
  const noticeIdRef = useRef(0);
  const noticeTimersRef = useRef<Set<number>>(new Set());
  const lastActionRef = useRef<{ key: string; at: number } | null>(null);
  const lastStoredTokenRef = useRef<string | null>(null);

  const [roomId, setRoomId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [hand, setHand] = useState<HandMessage | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const restorePromiseRef = useRef<Promise<GameRoom> | null>(null);

  if (!sdkRef.current) sdkRef.current = new ColyseusSDK(SERVER_URL);

  const pushNotice = useCallback((level: NoticeLevel, message: string) => {
    const id = ++noticeIdRef.current;
    const notice: Notice = { id, level, message, at: Date.now() };
    setNotices((previous) => [...previous.slice(-29), notice]);
    const timer = window.setTimeout(() => {
      noticeTimersRef.current.delete(timer);
      setNotices((previous) => previous.filter((item) => item.id !== id));
    }, 7_000);
    noticeTimersRef.current.add(timer);
  }, []);

  const detachRoom = useCallback(() => {
    detachRef.current?.();
    detachRef.current = null;
    roomRef.current = null;
  }, []);

  const attachRoom = useCallback(
    (room: GameRoom) => {
      detachRoom();
      roomRef.current = room;
      setRoomId(room.roomId);
      setPlayerId(room.sessionId);
      setSnapshot(readSnapshot(room.state));
      setHand(null);
      setError(null);
      setStatus("connected");
      storeReconnection(room.reconnectionToken);

      const onState = (state: LeastCountStateType) => {
        setSnapshot(readSnapshot(state));
        const token = room.reconnectionToken;
        if (token && token !== lastStoredTokenRef.current) {
          lastStoredTokenRef.current = token;
          storeReconnection(token);
        }
      };
      room.onStateChange(onState);
      room.onMessage<WelcomeMessage>("welcome", (message) => {
        setPlayerId(message.playerId);
      });
      room.onMessage<HandMessage>("hand", (message) => {
        setHand(message);
      });
      room.onMessage<NoticeMessage>("notice", (message) => {
        pushNotice(message.level, message.message);
      });
      room.onMessage<ErrorMessage>("error", (message) => {
        setError(message.message);
      });
      room.onDrop(() => {
        setStatus("reconnecting");
      });
      room.onReconnect(() => {
        setStatus("connected");
        storeReconnection(room.reconnectionToken);
        pushNotice("success", "Reconnected. Your seat is still yours.");
      });
      room.onLeave((code, reason) => {
        setStatus("offline");
        if (!leavingRef.current) {
          setError(
            reason
              ? `The table connection closed: ${reason}`
              : "The connection to the table closed. You can return home and try again.",
          );
        }
        void code;
      });
      room.onError((_code, reason) => {
        setError(reason ?? "The table server reported an error.");
      });

      detachRef.current = () => {
        room.onStateChange.remove(onState);
        room.removeAllListeners();
      };
    },
    [detachRoom, pushNotice],
  );

  const rememberName = useCallback((name: string) => {
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // Name persistence is a convenience only.
    }
  }, []);

  const putRoomInUrl = useCallback((id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("room", id);
    window.history.replaceState(null, "", url);
  }, []);

  const clearRoomFromUrl = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState(null, "", url);
  }, []);

  // A reload or a closed tab loses the live socket but not necessarily the
  // seat. Colyseus reconnection tokens let this browser reclaim the same
  // session before the server hands the seat to a bot.
  useEffect(() => {
    const token = readStoredReconnection();
    if (!token) return;
    const separator = token.indexOf(":");
    const storedRoomId = separator === -1 ? "" : token.slice(0, separator);
    const fromUrl = roomCodeFromLocation();
    if (fromUrl && fromUrl !== storedRoomId) return;

    let active = true;
    setStatus("connecting");
    restorePromiseRef.current ??= sdkRef.current!.reconnect(
      token,
      LeastCountState,
    ) as Promise<GameRoom>;
    restorePromiseRef.current
      .then((room) => {
        if (!active) return;
        attachRoom(room);
        putRoomInUrl(room.roomId);
      })
      .catch(() => {
        if (!active) return;
        clearStoredReconnection();
        setStatus("idle");
      });

    return () => {
      active = false;
    };
  }, [attachRoom, putRoomInUrl]);

  const createTable = useCallback(
    async (rawName: string): Promise<boolean> => {
      const name = rawName.trim();
      if (!name) {
        setError("Enter a name so the table knows what to call you.");
        return false;
      }
      setError(null);
      setStatus("connecting");
      try {
        const room = (await sdkRef.current!.create(
          ROOM_NAME,
          { name },
          LeastCountState,
        )) as GameRoom;
        attachRoom(room);
        rememberName(name);
        putRoomInUrl(room.roomId);
        return true;
      } catch (cause) {
        setStatus("idle");
        setError(messageFromError(cause));
        return false;
      }
    },
    [attachRoom, putRoomInUrl, rememberName],
  );

  const joinTable = useCallback(
    async (rawCode: string, rawName: string): Promise<boolean> => {
      const code = rawCode.trim();
      const name = rawName.trim();
      if (!code) {
        setError("Enter the table code from your host.");
        return false;
      }
      if (!name) {
        setError("Enter a name so the table knows what to call you.");
        return false;
      }
      setError(null);
      setStatus("connecting");
      try {
        const room = (await sdkRef.current!.joinById(code, { name }, LeastCountState)) as GameRoom;
        attachRoom(room);
        rememberName(name);
        putRoomInUrl(room.roomId);
        return true;
      } catch (cause) {
        setStatus("idle");
        setError(messageFromError(cause));
        return false;
      }
    },
    [attachRoom, putRoomInUrl, rememberName],
  );

  const leaveTable = useCallback(async () => {
    leavingRef.current = true;
    const room = roomRef.current;
    detachRoom();
    if (room) {
      await room.leave().catch(() => undefined);
    }
    for (const timer of noticeTimersRef.current) window.clearTimeout(timer);
    noticeTimersRef.current.clear();
    clearStoredReconnection();
    lastStoredTokenRef.current = null;
    setRoomId("");
    setPlayerId("");
    setSnapshot(null);
    setHand(null);
    setNotices([]);
    setError(null);
    setStatus("idle");
    clearRoomFromUrl();
    leavingRef.current = false;
  }, [clearRoomFromUrl, detachRoom]);

  const setReady = useCallback((ready: boolean) => {
    roomRef.current?.send("ready", { ready });
  }, []);

  const startMatch = useCallback((targetScore: number) => {
    roomRef.current?.send("start", { targetScore });
  }, []);

  const sendAction = useCallback(
    (message: { type: string; source?: string; cardId?: string; rank?: string }) => {
      const room = roomRef.current;
      if (!room) return;

      // Suppress double-clicks of the same action without dropping a legitimate
      // draw followed immediately by a discard (different action keys).
      const key =
        message.type === "discard"
          ? `discard:${message.cardId ?? ""}`
          : `${message.type}:${message.source ?? ""}:${message.rank ?? ""}`;
      const now = Date.now();
      const last = lastActionRef.current;
      if (last && last.key === key && now - last.at < 300) return;
      lastActionRef.current = { key, at: now };
      room.send("action", message);
    },
    [],
  );

  const draw = useCallback(
    (source: "deck" | "open") => {
      sendAction({ type: "draw", source });
    },
    [sendAction],
  );

  const discard = useCallback(
    (cardId: string) => {
      sendAction({ type: "discard", cardId });
    },
    [sendAction],
  );

  const dropOpen = useCallback(() => {
    sendAction({ type: "drop_open" });
  }, [sendAction]);

  const dropSet = useCallback(
    (rank: string) => {
      sendAction({ type: "drop_set", rank });
    },
    [sendAction],
  );

  const show = useCallback(() => {
    sendAction({ type: "show" });
  }, [sendAction]);

  const copyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of noticeTimersRef.current) window.clearTimeout(timer);
      noticeTimersRef.current.clear();
      const room = roomRef.current;
      detachRef.current?.();
      detachRef.current = null;
      roomRef.current = null;
      if (room) void room.leave().catch(() => undefined);
    };
  }, []);

  return {
    roomId,
    playerId,
    snapshot,
    hand,
    status,
    error,
    notices,
    createTable,
    joinTable,
    leaveTable,
    setReady,
    startMatch,
    draw,
    discard,
    dropOpen,
    dropSet,
    show,
    copyText,
    clearError: () => setError(null),
    dismissNotice: (id: number) => {
      setNotices((previous) => previous.filter((notice) => notice.id !== id));
    },
  };
}

export function useServerNow(snapshot: GameSnapshot | null): number {
  const offsetRef = useRef(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!snapshot) return;
    offsetRef.current = snapshot.serverTime - Date.now();
    setNow(Date.now() + offsetRef.current);
  }, [snapshot]);

  useEffect(() => {
    if (!snapshot) return;
    const timer = window.setInterval(() => {
      setNow(Date.now() + offsetRef.current);
    }, 250);
    return () => window.clearInterval(timer);
  }, [snapshot]);

  return now;
}
