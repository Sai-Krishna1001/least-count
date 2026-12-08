"use client";

import { useState } from "react";
import { MiniHand } from "./card";
import { Avatar, Badge, formatCountdown } from "./ui";
import type { GameSnapshot, PublicPlayer } from "./use-game";
import type { PublicRoundResult } from "@least-count/protocol";

function namesList(names: string[]): string {
  if (names.length === 0) return "nobody";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function showOutcome(result: PublicRoundResult, players: PublicPlayer[]): string {
  if (result.reason === "turn_limit") {
    return "The turn limit arrived before anyone showed. The lowest hand scored zero and the rest added their totals.";
  }
  const shower = players.find((player) => player.id === result.showerId);
  if (result.showValid) {
    return `${shower?.name ?? "The shower"} showed the lowest hand and won the round.`;
  }
  const activeTotals = Object.entries(result.totals);
  if (activeTotals.length === 0) return "The show failed.";
  const lowest = Math.min(...activeTotals.map(([, total]) => total));
  const lowestNames = activeTotals
    .filter(([, total]) => total === lowest)
    .map(([id]) => players.find((player) => player.id === id)?.name ?? "another player");
  return `${shower?.name ?? "The shower"} showed, but ${namesList(lowestNames)} held a lower hand. The highest hand sets the penalty.`;
}

export function RoundResultView({
  snapshot,
  serverNow,
}: {
  snapshot: GameSnapshot;
  serverNow: number;
}) {
  const result = snapshot.lastRound;
  if (!result) return null;
  const remaining = Math.max(0, snapshot.turnDeadline - serverNow);
  const eliminated = new Set(result.eliminated);

  return (
    <div className="modal-backdrop result-backdrop">
      <section
        className="modal result-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="round-result-title"
        data-testid="round-result"
      >
        <header className="modal-head">
          <div>
            <p className="eyebrow">
              Round {result.round} · {result.reason === "show" ? "shown" : "turn limit"}
            </p>
            <h2 id="round-result-title">
              {result.reason === "show"
                ? result.showValid
                  ? "The lowest hand wins"
                  : "The show was beaten"
                : "The round closes"}
            </h2>
          </div>
          <span className="countdown-chip" data-testid="next-round-countdown">
            Next round {formatCountdown(remaining)}
          </span>
        </header>

        <p className="result-lede">{showOutcome(result, snapshot.players)}</p>

        <div className="result-list">
          {snapshot.players.map((player) => {
            const cards = result.hands[player.id];
            const total = result.totals[player.id];
            const gained = result.roundPoints[player.id] ?? 0;
            const after = result.scoresAfter[player.id] ?? player.score;
            const isShower = result.showerId === player.id;
            return (
              <article
                key={player.id}
                className={`result-row ${isShower ? "is-shower" : ""} ${
                  eliminated.has(player.id) ? "is-eliminated" : ""
                }`}
                data-testid={`round-player-${player.id}`}
              >
                <div className="result-player">
                  <Avatar name={player.name} seat={player.seat} muted={player.eliminated} />
                  <div>
                    <strong>{player.name}</strong>
                    <span>
                      {cards ? `${cards.length} cards` : "already out"}
                      {isShower ? " · shower" : ""}
                    </span>
                  </div>
                </div>
                <div className="result-hand">
                  {cards ? <MiniHand cards={cards} /> : <span className="result-empty">—</span>}
                </div>
                <div className="result-numbers">
                  <span>
                    <small>Hand</small>
                    <strong>{total ?? "—"}</strong>
                  </span>
                  <span>
                    <small>Round</small>
                    <strong>{gained === 0 ? "0" : `+${gained}`}</strong>
                  </span>
                  <span>
                    <small>Score</small>
                    <strong>{after}</strong>
                  </span>
                </div>
                <div className="result-badges">
                  {eliminated.has(player.id) ? <Badge tone="bad">Eliminated</Badge> : null}
                  {isShower && result.showValid === false ? (
                    <Badge tone="warn">Wrong show</Badge>
                  ) : null}
                  {isShower && result.showValid === true ? (
                    <Badge tone="good">Won the round</Badge>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>

        <footer className="modal-foot">
          <span>Every hand is revealed at the end of a round.</span>
          <span className="foot-note">Scores carry into the next round.</span>
        </footer>
      </section>
    </div>
  );
}

export function MatchEndView({
  snapshot,
  onLeave,
}: {
  snapshot: GameSnapshot;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const result = snapshot.lastRound;
  const winner = snapshot.players.find((player) => player.id === snapshot.winnerId);
  const standings = [...snapshot.players].sort((a, b) => {
    const aScore = result?.scoresAfter[a.id] ?? a.score;
    const bScore = result?.scoresAfter[b.id] ?? b.score;
    return aScore - bScore || a.seat - b.seat;
  });

  async function copySeed() {
    if (!snapshot.seed) return;
    try {
      await navigator.clipboard.writeText(snapshot.seed);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="modal-backdrop result-backdrop">
      <section
        className="modal match-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="match-result-title"
        data-testid="match-result"
      >
        <div className="match-crest" aria-hidden="true">
          ♛
        </div>
        <p className="eyebrow">Match complete · {result?.round ?? snapshot.round} rounds</p>
        <h2 id="match-result-title" data-testid="winner-name">
          {winner?.name ?? "The table"} wins
        </h2>
        <p className="match-lede">
          {winner?.eliminated
            ? "Everyone crossed the target together; the tiebreak went to the lowest final score."
            : `${winner?.name ?? "The winner"} is the last player under ${snapshot.targetScore} points.`}
        </p>

        <div className="match-stats">
          <span>
            <small>Rounds</small>
            <strong>{result?.round ?? snapshot.round}</strong>
          </span>
          <span>
            <small>Players</small>
            <strong>{snapshot.players.length}</strong>
          </span>
          <span>
            <small>Rules</small>
            <strong>v{snapshot.rulesVersion}</strong>
          </span>
        </div>

        <div className="standings">
          {standings.map((player, index) => (
            <article
              key={player.id}
              className={`standing ${player.id === winner?.id ? "is-winner" : ""}`}
            >
              <span className="standing-rank">{index + 1}</span>
              <Avatar
                name={player.name}
                seat={player.seat}
                muted={player.eliminated && player.id !== winner?.id}
              />
              <div className="standing-name">
                <strong>{player.name}</strong>
                <span>
                  {player.id === winner?.id
                    ? "Winner"
                    : player.eliminated
                      ? "Eliminated"
                      : "Runner-up"}
                </span>
              </div>
              {result?.hands[player.id] ? (
                <span className="standing-hand">
                  <MiniHand cards={result.hands[player.id]!} />
                </span>
              ) : null}
              <span className="standing-score">
                {result?.scoresAfter[player.id] ?? player.score}
                <small> pts</small>
              </span>
            </article>
          ))}
        </div>

        <div className="seed-box">
          <span>
            <small>Deterministic match seed</small>
            <code data-testid="match-seed">{snapshot.seed || "unavailable"}</code>
          </span>
          <button type="button" className="button button-ghost" onClick={copySeed}>
            {copied ? "Copied" : "Copy seed"}
          </button>
        </div>

        <footer className="modal-foot">
          <span>Thanks for playing. A new table is one click away.</span>
          <button type="button" className="button button-brass" onClick={onLeave}>
            Leave table
          </button>
        </footer>
      </section>
    </div>
  );
}
