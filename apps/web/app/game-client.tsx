"use client";

import { useEffect, useRef, useState } from "react";
import { MatchEndView, RoundResultView } from "./result-view";
import { RulesDialog } from "./rules-dialog";
import { ServerStatus } from "./server-status";
import { playSound } from "./sound";
import { TableView } from "./table-view";
import { Avatar, Badge, ConnectionPill, SectionTitle } from "./ui";
import {
  readStoredName,
  readStoredSound,
  roomCodeFromLocation,
  storeSound,
  useGame,
  useServerNow,
  type ConnectionStatus,
  type GameSnapshot,
  type Notice,
} from "./use-game";

function ErrorBanner({
  error,
  offline,
  onDismiss,
  onHome,
}: {
  error: string;
  offline: boolean;
  onDismiss: () => void;
  onHome: () => void;
}) {
  return (
    <div className="error-banner" role="alert" data-testid="error-banner">
      <span className="error-mark" aria-hidden="true">
        !
      </span>
      <p>{error}</p>
      <div className="error-actions">
        {offline ? (
          <button type="button" className="button button-small button-brass" onClick={onHome}>
            Return home
          </button>
        ) : null}
        <button type="button" className="button button-small button-ghost" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function HomeView({
  name,
  setName,
  joinCode,
  setJoinCode,
  mode,
  setMode,
  status,
  invitedCode,
  onCreate,
  onJoin,
}: {
  name: string;
  setName: (value: string) => void;
  joinCode: string;
  setJoinCode: (value: string) => void;
  mode: "create" | "join";
  setMode: (mode: "create" | "join") => void;
  status: ConnectionStatus;
  invitedCode: string;
  onCreate: () => void;
  onJoin: () => void;
}) {
  const busy = status === "connecting";

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Two to six players · two decks · thirteen cards each</p>
          <h1>
            Shed your hand.
            <br />
            <em>Show the lowest count.</em>
          </h1>
          <p className="lede">
            A real-time card table with private hands and a server that checks every move. Drop
            first, then pick from the deck or take the open card. Show at ten points or fewer. Share
            a six-digit code and play a full match from a laptop or a phone.
          </p>
          <div className="hero-chips" aria-label="Game facts">
            <span>2–6 players</span>
            <span>13 cards each</span>
            <span>45-second turns</span>
            <span>Target 100 / 150 / 200</span>
          </div>
          <div className="hero-proof">
            <div>
              <strong>13</strong>
              <span>private cards each</span>
            </div>
            <div>
              <strong>2</strong>
              <span>jokers in the deck</span>
            </div>
            <div>
              <strong>0</strong>
              <span>accounts required</span>
            </div>
          </div>
        </div>

        <div className="seat-card">
          <div className="seat-card-head">
            <p className="eyebrow">The table is open</p>
            <h2>{mode === "create" ? "Deal a new table" : "Join a table"}</h2>
            <p>
              {mode === "create"
                ? "You will be the host. Ready up, then deal the first round."
                : "Enter the code your host shared with you."}
            </p>
          </div>

          <div className="mode-switch" role="tablist" aria-label="Create or join a table">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "create"}
              className={mode === "create" ? "is-active" : ""}
              onClick={() => setMode("create")}
            >
              Create
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "join"}
              className={mode === "join" ? "is-active" : ""}
              onClick={() => setMode("join")}
            >
              Join
            </button>
          </div>

          <form
            className="seat-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (mode === "create") onCreate();
              else onJoin();
            }}
          >
            {invitedCode && mode === "join" ? (
              <p className="invite-note" data-testid="invite-note">
                You were invited to table <code>{invitedCode}</code>.
              </p>
            ) : null}

            <label className="field">
              <span>Your name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={24}
                autoComplete="nickname"
                placeholder="e.g. Ada"
                data-testid="name-input"
                required
              />
            </label>

            {mode === "join" ? (
              <label className="field">
                <span>Table code</span>
                <input
                  value={joinCode}
                  onChange={(event) =>
                    setJoinCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  autoComplete="off"
                  autoCapitalize="none"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  spellCheck={false}
                  placeholder="Six-digit code"
                  className="mono-input"
                  data-testid="join-code"
                  required
                />
              </label>
            ) : (
              <p className="fineprint">
                A table seats six. The room locks when the host starts the match.
              </p>
            )}

            <button
              type="submit"
              className="button button-brass button-wide"
              disabled={busy}
              data-testid={mode === "create" ? "create-table" : "join-table"}
            >
              {busy ? "Opening the table…" : mode === "create" ? "Create table" : "Join table"}
            </button>
          </form>

          <p className="fineprint seat-foot">
            No account, no download. Your hand is sent only to your connection.
          </p>
        </div>
      </section>

      <section className="how" aria-label="How a round works">
        <SectionTitle eyebrow="The shape of a round" title="Drop. Pick. Show.">
          Thirteen cards stay in front of you. Each turn starts with a drop, then a pick — unless a
          set of three or more ends it on the spot.
        </SectionTitle>
        <div className="how-grid">
          <article className="how-card">
            <span className="how-number">01</span>
            <h3>Thirteen private cards</h3>
            <p>
              Every player is dealt thirteen cards from two decks and two jokers. Nobody can see
              another hand in the browser — not even by opening developer tools.
            </p>
          </article>
          <article className="how-card">
            <span className="how-number">02</span>
            <h3>Drop, then pick</h3>
            <p>
              Drop one card or a same-rank group. Then pick the closed top card or take the open
              card. Drop three or more of one rank and your turn ends without a pick.
            </p>
          </article>
          <article className="how-card">
            <span className="how-number">03</span>
            <h3>Show at ten or less</h3>
            <p>
              At the start of your turn, show if your hand totals 10 or fewer. If nobody is lower
              you win the round; if someone is, the highest hand becomes your penalty.
            </p>
          </article>
        </div>
      </section>

      <footer className="home-foot">
        <span>Least Count · rules version 3</span>
        <span>Built for desktop and mobile · every action checked server-side</span>
      </footer>
    </div>
  );
}

function PlayerSeat({
  player,
  isYou,
}: {
  player: GameSnapshot["players"][number];
  isYou: boolean;
}) {
  return (
    <article
      className={`seat ${player.ready ? "is-ready" : ""} ${player.eliminated ? "is-out" : ""}`}
    >
      <Avatar name={player.name} seat={player.seat} muted={!player.connected} />
      <div className="seat-identity">
        <strong>
          {player.name}
          {isYou ? " · you" : ""}
        </strong>
        <span>
          Seat {player.seat + 1}
          {player.host ? " · host" : ""}
        </span>
      </div>
      <div className="seat-badges">
        {player.host ? <Badge tone="brass">Host</Badge> : null}
        {!player.connected ? <Badge tone="bad">Away</Badge> : null}
        {player.ready ? <Badge tone="good">Ready</Badge> : <Badge>Not ready</Badge>}
      </div>
    </article>
  );
}

function LobbyView({
  snapshot,
  roomId,
  playerId,
  status,
  inviteUrl,
  copied,
  target,
  onTarget,
  onCopyCode,
  onCopyLink,
  onShare,
  onReady,
  onStart,
}: {
  snapshot: GameSnapshot;
  roomId: string;
  playerId: string;
  status: ConnectionStatus;
  inviteUrl: string;
  copied: "code" | "link" | null;
  target: number;
  onTarget: (value: number) => void;
  onCopyCode: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  onReady: () => void;
  onStart: () => void;
}) {
  const me = snapshot.players.find((player) => player.id === playerId);
  const isHost = snapshot.hostId === playerId;
  const connectedPlayers = snapshot.players.filter((player) => player.connected);
  const allReady = connectedPlayers.length >= 2 && connectedPlayers.every((player) => player.ready);
  const openSeats = Math.max(0, 6 - snapshot.players.length);
  const notReady = connectedPlayers.filter((player) => !player.ready).length;
  const targets = [100, 150, 200];

  return (
    <div className="lobby">
      <div className="lobby-main">
        <section className="room-heading">
          <p className="eyebrow">Your table code</p>
          <div className="room-code-row">
            <h1 data-testid="room-code">{roomId}</h1>
            <button type="button" className="button button-ghost button-small" onClick={onCopyCode}>
              {copied === "code" ? "Copied" : "Copy code"}
            </button>
          </div>
          <p className="room-lede">
            Share the code or the invite link. The room locks the moment the host starts the match.
          </p>
        </section>

        <section className="invite-panel" aria-label="Invite players">
          <span className="invite-label">Invite link</span>
          <code className="invite-link">{inviteUrl}</code>
          <div className="invite-actions">
            <button type="button" className="button button-ghost button-small" onClick={onCopyLink}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
            <button type="button" className="button button-ghost button-small" onClick={onShare}>
              Share
            </button>
          </div>
        </section>

        <section className="seats-panel">
          <div className="panel-heading">
            <h2>Seats</h2>
            <span>{snapshot.players.length} / 6 taken</span>
          </div>
          <div className="seats-grid">
            {snapshot.players.map((player) => (
              <PlayerSeat key={player.id} player={player} isYou={player.id === playerId} />
            ))}
            {Array.from({ length: openSeats }).map((_, index) => (
              <article className="seat seat-open" key={`open-${index}`}>
                <span className="empty-avatar" aria-hidden="true">
                  +
                </span>
                <div className="seat-identity">
                  <strong>Open seat</strong>
                  <span>Waiting for a player</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      <aside className="lobby-side">
        <section className="ready-panel">
          <p className="eyebrow">Before the deal</p>
          <h2>{snapshot.status}</h2>
          <ul className="checklist">
            <li className={connectedPlayers.length >= 2 ? "is-done" : ""}>
              At least two players connected
            </li>
            <li className={allReady ? "is-done" : ""}>
              {notReady === 0
                ? "Everyone is ready"
                : `${notReady} player${notReady === 1 ? "" : "s"} still deciding`}
            </li>
            <li>Host starts the first round</li>
          </ul>

          <div className="target-picker" role="group" aria-label="Match target">
            <span className="target-label">Match target</span>
            <div className="target-options">
              {targets.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`target-option ${target === value ? "is-active" : ""}`}
                  onClick={() => isHost && onTarget(value)}
                  disabled={!isHost || status !== "connected"}
                  aria-pressed={target === value}
                  data-testid={`target-${value}`}
                >
                  {value}
                </button>
              ))}
            </div>
            <small>
              {isHost
                ? "Last player under the target wins."
                : "The host chooses the target before the deal."}
            </small>
          </div>

          <button
            type="button"
            className={`button button-wide ${me?.ready ? "button-ghost" : "button-brass"}`}
            onClick={onReady}
            disabled={!me || status !== "connected"}
            data-testid="ready-toggle"
          >
            {me?.ready ? "Ready — tap to undo" : "I’m ready"}
          </button>

          {isHost ? (
            <button
              type="button"
              className="button button-wide button-primary"
              onClick={onStart}
              disabled={!allReady || status !== "connected"}
              data-testid="start-match"
            >
              {allReady ? "Deal the first round" : "Waiting for everyone to ready up"}
            </button>
          ) : (
            <p className="host-wait">The host will deal when everyone is ready.</p>
          )}
        </section>

        <section className="lobby-rules">
          <p className="eyebrow">The short version</p>
          <h2>Show the lowest hand.</h2>
          <ul>
            <li>Thirteen cards each from two decks and two jokers.</li>
            <li>
              On your turn: drop one card or a same-rank group, then pick from the deck or take the
              open card. A set of three or more ends the turn with no pick.
            </li>
            <li>Show only at the start of your turn with a hand total of 10 or fewer.</li>
            <li>If someone is strictly lower, your penalty is the highest hand total.</li>
            <li>Cross the match target and you are out; the last player under it wins.</li>
          </ul>
        </section>

        <section className="lobby-facts">
          <span>
            <small>Turns</small>
            <strong>45s</strong>
          </span>
          <span>
            <small>Reconnect</small>
            <strong>5 min</strong>
          </span>
          <span>
            <small>Rules</small>
            <strong>v{snapshot.rulesVersion}</strong>
          </span>
        </section>
      </aside>
    </div>
  );
}

function ToastStack({
  notices,
  onDismiss,
}: {
  notices: Notice[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div className="toast-stack" aria-live="polite">
      {notices.slice(-3).map((notice) => (
        <div className={`toast toast-${notice.level}`} key={notice.id}>
          <span className="toast-mark" aria-hidden="true">
            {notice.level === "success" ? "✓" : notice.level === "warn" ? "!" : "·"}
          </span>
          <p>{notice.message}</p>
          <button type="button" className="toast-close" onClick={() => onDismiss(notice.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

function LoadingTable() {
  return (
    <div className="loading-table" role="status" aria-live="polite">
      <div className="loading-card">
        <span className="loading-glyph" aria-hidden="true">
          ♠
        </span>
        <h2>Finding your seat…</h2>
        <p>The table state will arrive in a moment.</p>
      </div>
    </div>
  );
}

export function GameClient() {
  const game = useGame();
  const snapshot = game.snapshot;
  const serverNow = useServerNow(snapshot);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [mode, setMode] = useState<"create" | "join">("create");
  const [soundOn, setSoundOn] = useState(true);
  const [target, setTarget] = useState(100);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const prevTurnRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const invitedCodeRef = useRef("");

  useEffect(() => {
    const storedName = readStoredName();
    if (storedName) setName(storedName);
    const code = roomCodeFromLocation();
    if (code) {
      invitedCodeRef.current = code;
      setJoinCode(code);
      setMode("join");
    }
    setSoundOn(readStoredSound());
  }, []);

  useEffect(() => {
    const current = snapshot;
    if (!current) return;
    const me = current.players.find((player) => player.id === game.playerId);
    const turnKey =
      current.phase === "playing" && me
        ? `${current.round}:${current.turnSeat}:${me.seat === current.turnSeat ? "me" : "them"}`
        : null;
    if (turnKey && turnKey.endsWith("me") && turnKey !== prevTurnRef.current) {
      playSound("turn", soundOn);
    }
    prevTurnRef.current = turnKey;

    if (prevPhaseRef.current === "playing" && current.phase === "round_end") {
      playSound(current.lastRound?.reason === "show" ? "show" : "round", soundOn);
    }
    if (prevPhaseRef.current !== "match_end" && current.phase === "match_end") {
      playSound("win", soundOn);
    }
    prevPhaseRef.current = current.phase;
  }, [snapshot, game.playerId, soundOn]);

  useEffect(() => {
    if (!game.error) return;
    playSound("error", soundOn);
  }, [game.error, soundOn]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    storeSound(next);
    playSound("draw", next);
  }

  function markCopied(kind: "code" | "link") {
    setCopied(kind);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(null), 2_000);
  }

  async function copyText(kind: "code" | "link", text: string) {
    if (await game.copyText(text)) markCopied(kind);
  }

  const inviteUrl =
    typeof window !== "undefined" && game.roomId
      ? `${window.location.origin}/?room=${encodeURIComponent(game.roomId)}`
      : "";

  async function shareInvite() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Least Count",
          text: "Take a seat at my Least Count table.",
          url: inviteUrl,
        });
        return;
      } catch {
        // Falling back to the clipboard is the useful default when share is cancelled.
      }
    }
    await copyText("link", inviteUrl);
  }

  function leave() {
    const inPlay = snapshot && snapshot.phase !== "lobby" && snapshot.phase !== "match_end";
    if (
      inPlay &&
      !window.confirm(
        "Leave this match? Your seat will be taken over by a bot and your score stays at the table.",
      )
    ) {
      return;
    }
    void game.leaveTable();
  }

  const offline = game.status === "offline";

  return (
    <main className={`app ${game.roomId ? "app-in-room" : ""}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            ♠
          </span>
          <span className="brand-copy">
            <span className="brand-name">Least Count</span>
            <span className="brand-tag">Hidden hands · honest server</span>
          </span>
        </div>

        <div className="topbar-actions">
          {game.roomId ? (
            <ConnectionPill status={game.status} testId="connection-status" />
          ) : (
            <ServerStatus />
          )}
          <button type="button" className="icon-button" onClick={() => setRulesOpen(true)}>
            Rules
          </button>
          {game.roomId ? (
            <button
              type="button"
              className="icon-button"
              onClick={toggleSound}
              aria-pressed={soundOn}
            >
              {soundOn ? "Sound on" : "Sound off"}
            </button>
          ) : null}
          {game.roomId ? (
            <button type="button" className="button button-ghost button-small" onClick={leave}>
              Leave
            </button>
          ) : null}
        </div>
      </header>

      {game.status === "reconnecting" && game.roomId ? (
        <div className="reconnect-banner" role="status" data-testid="reconnect-banner">
          <span className="reconnect-dot" aria-hidden="true" />
          <strong>Connection lost.</strong>
          <span>Holding your seat and reconnecting automatically.</span>
        </div>
      ) : null}

      {game.error ? (
        <ErrorBanner
          error={game.error}
          offline={offline}
          onDismiss={game.clearError}
          onHome={leave}
        />
      ) : null}

      {!game.roomId ? (
        <HomeView
          name={name}
          setName={setName}
          joinCode={joinCode}
          setJoinCode={setJoinCode}
          mode={mode}
          setMode={setMode}
          status={game.status}
          invitedCode={invitedCodeRef.current}
          onCreate={() => void game.createTable(name)}
          onJoin={() => void game.joinTable(joinCode, name)}
        />
      ) : !snapshot ? (
        <LoadingTable />
      ) : snapshot.phase === "lobby" ? (
        <LobbyView
          snapshot={snapshot}
          roomId={game.roomId}
          playerId={game.playerId}
          status={game.status}
          inviteUrl={inviteUrl}
          copied={copied}
          target={target}
          onTarget={setTarget}
          onCopyCode={() => void copyText("code", game.roomId)}
          onCopyLink={() => void copyText("link", inviteUrl)}
          onShare={() => void shareInvite()}
          onReady={() =>
            game.setReady(!snapshot.players.find((p) => p.id === game.playerId)?.ready)
          }
          onStart={() => game.startMatch(target)}
        />
      ) : (
        <>
          <TableView
            snapshot={snapshot}
            hand={game.hand}
            playerId={game.playerId}
            status={game.status}
            notices={game.notices}
            serverNow={serverNow}
            onDrop={game.drop}
            onPick={game.pick}
            onShow={game.show}
          />
          {snapshot.phase === "round_end" && snapshot.lastRound ? (
            <RoundResultView snapshot={snapshot} serverNow={serverNow} />
          ) : null}
          {snapshot.phase === "match_end" ? (
            <MatchEndView snapshot={snapshot} onLeave={leave} />
          ) : null}
        </>
      )}

      <ToastStack notices={game.notices} onDismiss={game.dismissNotice} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </main>
  );
}
