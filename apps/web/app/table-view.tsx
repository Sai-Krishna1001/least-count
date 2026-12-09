"use client";

import { useEffect, useState } from "react";
import { cardLabel, cardPoints, cardRank, isLegalDropSelection } from "@least-count/engine";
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
  onDrop: (cardIds: string[]) => void;
  onPick: (source: "deck" | "open") => void;
  onShow: () => void;
}

function stageLabel(turnStage: string): string {
  return turnStage === "pick" ? "To pick" : "To drop";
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
          <span>
            {player.score} pts · {player.cardCount} cards
          </span>
        </div>
        {isTurn ? <span className="turn-spark" aria-label="On turn" /> : null}
      </div>

      <div className="opponent-hand" aria-label={`${player.cardCount} cards in hand`}>
        {Array.from({ length: Math.min(player.cardCount, 6) }).map((_, index) => (
          <CardBack key={index} size="tiny" />
        ))}
        {player.cardCount > 6 ? <span className="more-cards">+{player.cardCount - 6}</span> : null}
      </div>

      <div className="opponent-badges">
        {isTurn ? <Badge tone="good">{stageLabel(turnStage)}</Badge> : null}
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
  onDrop,
  onPick,
  onShow,
}: TableViewProps) {
  const me = snapshot.players.find((player) => player.id === playerId);
  const opponents = snapshot.players.filter((player) => player.id !== playerId);
  const turnPlayer = snapshot.players.find((player) => player.seat === snapshot.turnSeat);
  const connected = status === "connected";
  const isMyTurn =
    connected && snapshot.phase === "playing" && me !== undefined && snapshot.turnSeat === me.seat;
  const stage = snapshot.turnStage;
  const canDrop = isMyTurn && stage === "drop";
  const mustPick = isMyTurn && stage === "pick";
  const pendingDrop = hand?.pendingDrop ?? [];
  const remaining = Math.max(0, snapshot.turnDeadline - serverNow);
  const clockTotal = snapshot.phase === "playing" ? 45_000 : 8_000;
  const clockPercent = Math.max(0, Math.min(100, (remaining / clockTotal) * 100));
  const urgent = isMyTurn && remaining <= 10_000;
  const cards = hand
    ? [...hand.cards].sort(
        (a, b) =>
          cardPoints(b) - cardPoints(a) ||
          (cardRank(a) ?? "").localeCompare(cardRank(b) ?? "") ||
          a.localeCompare(b),
      )
    : [];
  const handTotal = hand?.total ?? 0;
  const topLabel = snapshot.topDiscard ? cardLabel(snapshot.topDiscard) : "the open card";
  const lastNotices = notices.slice(-4).reverse();

  const [selected, setSelected] = useState<string[]>([]);

  // A new stage, a new turn, or a committed drop clears any lingering selection.
  useEffect(() => {
    setSelected([]);
  }, [snapshot.round, snapshot.turnSeat, stage, playerId]);

  const toggleCard = (id: string) => {
    if (!canDrop) return;
    setSelected((current) => {
      if (current.includes(id)) return current.filter((held) => held !== id);
      if (current.length === 0) return [id];
      const anchorRank = cardRank(current[0]!);
      return cardRank(id) === anchorRank ? [...current, id] : [id];
    });
  };

  const selectionLegal = selected.length > 0 && isLegalDropSelection(selected);
  const selectionEndsTurn = selectionLegal && selected.length >= 3;
  const selectionPoints = selected.reduce((total, id) => total + cardPoints(id), 0);

  return (
    <div className="table-view">
      <div className="table-strip">
        <div className="table-strip-group">
          <span className="round-chip">Round {snapshot.round}</span>
          <span className="target-chip">Target {snapshot.targetScore}</span>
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
          <span className="deck-chip">Open {snapshot.discardCount}</span>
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
              turnStage={stage}
            />
          ))
        )}
      </section>

      <section className="felt" aria-label="The table">
        <div className="felt-ring" aria-hidden="true" />

        <div className="table-center">
          <button
            type="button"
            className={`pile pile-deck ${mustPick ? "pile-live" : ""}`}
            onClick={() => onPick("deck")}
            disabled={!mustPick || snapshot.drawCount === 0}
            data-testid="draw-deck"
            aria-label={`Pick from the closed deck. ${snapshot.drawCount} cards remain.`}
          >
            <span className="deck-stack" aria-hidden="true">
              <CardBack size="small" />
              <CardBack size="small" />
              <CardBack size="small" />
            </span>
            <span className="pile-caption">
              <strong>Closed deck</strong>
              <span>
                {snapshot.drawCount} hidden{snapshot.jokerOnTop ? " · joker on top" : ""}
              </span>
            </span>
          </button>

          <div className="turn-console" data-testid="turn-banner" aria-live="polite">
            {snapshot.phase !== "playing" ? (
              <>
                <p className="eyebrow">Table pause</p>
                <h2>{snapshot.phase === "match_end" ? "Match complete" : "Round complete"}</h2>
                <p className="console-copy">{snapshot.status}</p>
              </>
            ) : canDrop ? (
              <>
                <p className="eyebrow">Your turn · drop</p>
                <h2>
                  {selected.length === 0 ? "Choose cards to drop" : `${selected.length} selected`}
                </h2>
                <p className="console-copy">
                  Drop one card, a same-rank pair, or a set of three or more. Three or more ends
                  your turn; one or two means you pick afterwards.
                </p>
                <div className="action-row">
                  <button
                    type="button"
                    className="button button-brass button-small"
                    onClick={() => {
                      if (!selectionLegal) return;
                      onDrop(selected);
                      setSelected([]);
                    }}
                    disabled={!selectionLegal}
                    data-testid="drop-selected"
                  >
                    Drop {selected.length || ""}
                    {selected.length > 0 ? ` · ${selectionPoints} pts` : ""}
                  </button>
                  {hand?.canShow ? (
                    <button
                      type="button"
                      className="button button-ghost button-small"
                      onClick={onShow}
                      data-testid="show-hand"
                    >
                      Show {handTotal}
                    </button>
                  ) : null}
                </div>
                <span className="console-note" data-testid="drop-note">
                  {selected.length === 0
                    ? `Tap cards below. Open card: ${topLabel}.`
                    : selectionEndsTurn
                      ? "Set drop: no pick required, the turn ends here."
                      : selectionLegal
                        ? "After this drop you must pick from the deck or take the open card."
                        : "A group must share one rank (or be all jokers)."}
                </span>
              </>
            ) : mustPick ? (
              <>
                <p className="eyebrow">Your turn · pick</p>
                <h2>Pick one up</h2>
                <p className="console-copy">
                  Take the top of the closed deck or the open card. Your dropped cards join the pile
                  once you pick.
                </p>
                <span className="console-note">
                  Dropped: {pendingDrop.length > 0 ? pendingDrop.map(cardLabel).join(", ") : "none"}
                  {" · "}
                  {handTotal > 10
                    ? `${handTotal - 10} points above the show limit`
                    : "You can show at the start of your next turn."}
                </span>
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
                      : `${turnPlayer?.name ?? "They"} ${stage === "pick" ? "is picking a card" : "is choosing a drop"}.`}
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            className={`pile pile-discard ${mustPick ? "pile-live" : ""}`}
            onClick={() => onPick("open")}
            disabled={!mustPick || !snapshot.topDiscard}
            data-testid="draw-open"
            aria-label={
              snapshot.topDiscard
                ? `Take ${topLabel} from the open card. ${snapshot.discardCount} cards in the pile.`
                : "There is no open card."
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
              <strong>Open card</strong>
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
              <span className="eyebrow">Your hand · {cards.length} cards</span>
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

        {pendingDrop.length > 0 ? (
          <div className="pending-drop" data-testid="pending-drop">
            <span className="eyebrow">Dropped this turn</span>
            <div className="pending-drop-cards">
              {pendingDrop.map((id) => (
                <PlayingCard key={id} id={id} size="tiny" />
              ))}
            </div>
            <span className="pending-drop-hint">Joins the pile after your pick</span>
          </div>
        ) : null}

        <div className={`hand ${canDrop ? "hand-active" : ""}`} data-testid="hand">
          {cards.length === 0 ? (
            <div className="hand-skeleton" aria-label="Waiting for your cards">
              {Array.from({ length: 13 }).map((_, index) => (
                <CardBack key={index} size="small" />
              ))}
            </div>
          ) : (
            cards.map((id) => (
              <PlayingCard
                key={id}
                id={id}
                size="small"
                selected={selected.includes(id)}
                onClick={canDrop ? () => toggleCard(id) : undefined}
                disabled={!canDrop}
                highlight={hand?.pickedCardId === id}
                testId={`hand-card-${id}`}
              />
            ))
          )}
        </div>

        <p className="hand-hint" data-testid="hand-hint">
          {!connected
            ? "Reconnecting to the table…"
            : canDrop
              ? "Select cards to drop. Same-rank groups only; three or more ends your turn."
              : mustPick
                ? "Pick from the closed deck or take the open card to finish your turn."
                : snapshot.phase === "playing"
                  ? `Waiting for ${turnPlayer?.name ?? "the next player"} to finish their turn.`
                  : "The next round will begin automatically."}
        </p>
      </section>
    </div>
  );
}
