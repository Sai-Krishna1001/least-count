"use client";

import { cardLabel, cardPoints } from "@least-count/engine";
import type { HandMessage } from "@least-count/protocol";
import { CardBack, PlayingCard } from "./card";
import { Avatar, Badge, formatCountdown } from "./ui";
import type { ConnectionStatus, GameSnapshot, Notice, PublicPlayer } from "./use-game";

export interface TableViewProps {
  snapshot: GameSnapshot;
  hand: HandMessage | null;
  playerId: string;
  status: ConnectionStatus;
  notices: Notice[];
  serverNow: number;
  onDraw: (source: "deck" | "discard") => void;
  onDiscard: (cardId: string) => void;
  onCall: () => void;
}

function OpponentSeat({
  player,
  isTurn,
  turnStage,
}: {
  player: PublicPlayer;
  isTurn: boolean;
  turnStage: string;
}) {
  return (
    <article
      className={`opponent ${isTurn ? "is-turn" : ""} ${player.eliminated ? "is-eliminated" : ""}`}
      data-testid={`opponent-${player.id}`}
    >
      <div className="opponent-head">
        <Avatar name={player.name} seat={player.seat} muted={!player.connected} size="small" />
        <div className="opponent-identity">
          <strong>{player.name}</strong>
          <span>{player.score} pts</span>
        </div>
        {isTurn ? <span className="turn-spark" aria-label="On turn" /> : null}
      </div>

      <div className="opponent-hand" aria-label={`${player.cardCount} cards in hand`}>
        {Array.from({ length: Math.min(player.cardCount, 5) }).map((_, index) => (
          <CardBack key={index} size="tiny" />
        ))}
        {player.cardCount > 5 ? <span className="more-cards">+{player.cardCount - 5}</span> : null}
      </div>

      <div className="opponent-badges">
        {isTurn ? (
          <Badge tone="good">{turnStage === "draw" ? "To draw" : "To discard"}</Badge>
        ) : null}
        {player.bot ? <Badge tone="warn">Bot</Badge> : null}
        {!player.connected && !player.bot ? <Badge tone="bad">Away</Badge> : null}
        {player.eliminated ? <Badge tone="bad">Out</Badge> : null}
        {player.host && !player.eliminated ? <Badge tone="brass">Host</Badge> : null}
      </div>
    </article>
  );
}

export function TableView({
  snapshot,
  hand,
  playerId,
  status,
  notices,
  serverNow,
  onDraw,
  onDiscard,
  onCall,
}: TableViewProps) {
  const me = snapshot.players.find((player) => player.id === playerId);
  const opponents = snapshot.players.filter((player) => player.id !== playerId);
  const turnPlayer = snapshot.players.find((player) => player.seat === snapshot.turnSeat);
  const connected = status === "connected";
  const isMyTurn =
    connected && snapshot.phase === "playing" && me !== undefined && snapshot.turnSeat === me.seat;
  const canDraw = isMyTurn && snapshot.turnStage === "draw";
  const mustDiscard = isMyTurn && snapshot.turnStage === "discard";
  const remaining = Math.max(0, snapshot.turnDeadline - serverNow);
  const clockTotal = snapshot.phase === "playing" ? 45_000 : 8_000;
  const clockPercent = Math.max(0, Math.min(100, (remaining / clockTotal) * 100));
  const urgent = isMyTurn && remaining <= 10_000;
  const cards = hand
    ? [...hand.cards].sort((a, b) => cardPoints(b) - cardPoints(a) || a.localeCompare(b))
    : [];
  const handTotal = hand?.total ?? 0;
  const topLabel = snapshot.topDiscard ? cardLabel(snapshot.topDiscard) : "the discard";
  const lastNotices = notices.slice(-5).reverse();

  return (
    <div className="table-view">
      <div className="table-strip">
        <div className="table-strip-group">
          <span className="round-chip">Round {snapshot.round}</span>
          <span className="turn-chip">
            Turn {Math.min(snapshot.turnsTaken + 1, snapshot.turnLimit)} / {snapshot.turnLimit}
          </span>
        </div>
        <div className={`turn-timer ${isMyTurn ? "is-mine" : ""} ${urgent ? "is-urgent" : ""}`}>
          <div className="turn-timer-copy">
            <span>
              {snapshot.phase === "playing" ? (isMyTurn ? "Your clock" : "Turn clock") : "Break"}
            </span>
            <strong data-testid="turn-timer">{formatCountdown(remaining)}</strong>
          </div>
          <div className="timer-track" aria-hidden="true">
            <span style={{ width: `${clockPercent}%` }} />
          </div>
        </div>
        <div className="table-strip-group table-strip-right">
          <span className="deck-chip">Deck {snapshot.drawCount}</span>
        </div>
      </div>

      <section className="opponents" aria-label="Other players">
        {opponents.length === 0 ? (
          <p className="empty-table">The table is empty.</p>
        ) : (
          opponents.map((player) => (
            <OpponentSeat
              key={player.id}
              player={player}
              isTurn={snapshot.phase === "playing" && snapshot.turnSeat === player.seat}
              turnStage={snapshot.turnStage}
            />
          ))
        )}
      </section>

      <section className="felt" aria-label="The table">
        <div className="felt-ring" aria-hidden="true" />
        <div className="table-center">
          <button
            type="button"
            className={`pile pile-deck ${canDraw ? "pile-live" : ""}`}
            onClick={() => onDraw("deck")}
            disabled={!canDraw || snapshot.drawCount === 0}
            data-testid="draw-deck"
            aria-label={`Draw from the deck. ${snapshot.drawCount} cards remain.`}
          >
            <span className="deck-stack" aria-hidden="true">
              <CardBack size="small" />
              <CardBack size="small" />
              <CardBack size="small" />
            </span>
            <span className="pile-caption">
              <strong>Deck</strong>
              <span>{snapshot.drawCount} hidden</span>
            </span>
          </button>

          <div className="turn-console" data-testid="turn-banner" aria-live="polite">
            {snapshot.phase !== "playing" ? (
              <>
                <p className="eyebrow">Table pause</p>
                <h2>{snapshot.phase === "match_end" ? "Match complete" : "Round complete"}</h2>
                <p className="console-copy">{snapshot.status}</p>
              </>
            ) : isMyTurn && snapshot.turnStage === "draw" ? (
              <>
                <p className="eyebrow">Your turn · draw</p>
                <h2>Draw a card</h2>
                <p className="console-copy">
                  Then discard one. Call before you draw if you believe your hand is strictly
                  lowest.
                </p>
                <button
                  type="button"
                  className="button button-brass call-button"
                  onClick={onCall}
                  data-testid="call-least-count"
                >
                  Call Least Count
                </button>
                <span className="console-note">Only available before you draw.</span>
              </>
            ) : isMyTurn && snapshot.turnStage === "discard" ? (
              <>
                <p className="eyebrow">Your turn · discard</p>
                <h2>Discard one card</h2>
                <p className="console-copy">
                  Pick a card from your hand below. The server will return you to five cards.
                </p>
                <span className="console-note">A call is no longer available this turn.</span>
              </>
            ) : (
              <>
                <p className="eyebrow">Waiting on</p>
                <h2>{turnPlayer?.name ?? "The table"}</h2>
                <p className="console-copy">
                  {turnPlayer?.bot
                    ? "A bot is covering this seat."
                    : turnPlayer?.connected === false
                      ? "This seat is away; a bot will take over if they do not return."
                      : `${turnPlayer?.name ?? "They"} ${snapshot.turnStage === "draw" ? "is drawing" : "is discarding"}.`}
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            className={`pile pile-discard ${canDraw ? "pile-live" : ""}`}
            onClick={() => onDraw("discard")}
            disabled={!canDraw || snapshot.discardCount === 0}
            data-testid="draw-discard"
            aria-label={
              snapshot.topDiscard
                ? `Take ${topLabel} from the discard pile. ${snapshot.discardCount} cards in the pile.`
                : "The discard pile is empty."
            }
          >
            <span className="discard-card" aria-hidden="true">
              {snapshot.topDiscard ? (
                <PlayingCard id={snapshot.topDiscard} size="small" />
              ) : (
                <CardBack size="small" />
              )}
            </span>
            <span className="pile-caption">
              <strong>Discard</strong>
              <span>{snapshot.topDiscard ? topLabel : "empty"}</span>
            </span>
          </button>
        </div>

        <aside className="table-feed" aria-label="Table activity">
          <h3>Table talk</h3>
          {lastNotices.length === 0 ? (
            <p className="feed-empty">The dealer is shuffling.</p>
          ) : (
            <ol>
              {lastNotices.map((notice) => (
                <li key={notice.id} className={`feed-${notice.level}`}>
                  <span>{notice.message}</span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </section>

      <section className="own-panel" aria-label="Your hand">
        <div className="own-meta">
          <div className="own-identity">
            <Avatar name={me?.name ?? "You"} seat={me?.seat ?? 0} />
            <div>
              <span className="eyebrow">Your hand</span>
              <strong>
                {me?.name ?? "You"}
                {me?.host ? " · host" : ""}
                {me?.bot ? " · bot" : ""}
              </strong>
            </div>
          </div>
          <div className="own-stats">
            <span>
              <small>Hand total</small>
              <strong data-testid="hand-total">{handTotal}</strong>
            </span>
            <span>
              <small>Match score</small>
              <strong data-testid="match-score">{me?.score ?? 0}</strong>
            </span>
          </div>
        </div>

        <div className={`hand ${mustDiscard ? "hand-active" : ""}`} data-testid="hand">
          {cards.length === 0 ? (
            <div className="hand-skeleton" aria-label="Waiting for your cards">
              {Array.from({ length: 5 }).map((_, index) => (
                <CardBack key={index} size="small" />
              ))}
            </div>
          ) : (
            cards.map((id) => (
              <PlayingCard
                key={id}
                id={id}
                onClick={mustDiscard && connected ? () => onDiscard(id) : undefined}
                disabled={!mustDiscard || !connected}
                highlight={mustDiscard && hand?.drawnCardId === id}
                testId={`hand-card-${id}`}
              />
            ))
          )}
        </div>

        <p className="hand-hint" data-testid="hand-hint">
          {!connected
            ? "Reconnecting to the table…"
            : mustDiscard
              ? "Tap or press a card to discard it."
              : isMyTurn
                ? `Draw from the deck, or take ${topLabel} from the discard pile.`
                : snapshot.phase === "playing"
                  ? `Waiting for ${turnPlayer?.name ?? "the next player"} to finish their turn.`
                  : "The next round will begin automatically."}
        </p>
      </section>
    </div>
  );
}
