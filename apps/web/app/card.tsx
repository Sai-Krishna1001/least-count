"use client";

import {
  cardAriaLabel,
  cardIsRed,
  cardPoints,
  cardSuitSymbol,
  cardLabel,
  getCard,
} from "@least-count/engine";

export interface PlayingCardProps {
  id: string;
  size?: "normal" | "small" | "tiny";
  selected?: boolean;
  highlight?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  className?: string;
}

export function PlayingCard({
  id,
  size = "normal",
  selected = false,
  highlight = false,
  dimmed = false,
  onClick,
  disabled = false,
  testId,
  className = "",
}: PlayingCardProps) {
  const card = getCard(id);
  const classes = [
    "playing-card",
    cardIsRed(id) ? "card-red" : "card-black",
    `card-${size}`,
    selected ? "card-selected" : "",
    highlight ? "card-highlight" : "",
    dimmed ? "card-dimmed" : "",
    onClick ? "card-interactive" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const face = (
    <>
      <span className="card-corner" aria-hidden="true">
        <span className="card-rank">{card.joker ? "★" : card.rank}</span>
        <span className="card-suit">{cardSuitSymbol(id)}</span>
      </span>
      {card.joker ? (
        <span className="card-center card-joker" aria-hidden="true">
          JOKER
        </span>
      ) : (
        <span className="card-center card-pip" aria-hidden="true">
          {cardSuitSymbol(id)}
        </span>
      )}
      <span className="card-points" aria-hidden="true">
        {card.joker ? "20" : card.points}
      </span>
      <span className="sr-only">
        {cardAriaLabel(id)} · {cardLabel(id)}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        disabled={disabled}
        aria-label={`${cardAriaLabel(id)}${highlight ? ", just drawn" : ""}${
          selected ? ", selected" : ""
        }`}
        aria-pressed={selected}
        data-testid={testId}
        data-card-id={id}
        data-points={cardPoints(id)}
      >
        {face}
      </button>
    );
  }

  return (
    <div
      className={classes}
      data-testid={testId}
      data-card-id={id}
      data-points={cardPoints(id)}
      aria-label={cardAriaLabel(id)}
    >
      {face}
    </div>
  );
}

export function CardBack({
  size = "small",
  className = "",
}: {
  size?: "normal" | "small" | "tiny";
  className?: string;
}) {
  return (
    <div className={`playing-card card-back card-${size} ${className}`} aria-hidden="true">
      <span className="card-back-mark">LC</span>
    </div>
  );
}

export function MiniHand({ cards, revealed = true }: { cards: string[]; revealed?: boolean }) {
  return (
    <span className="mini-hand" aria-label={revealed ? "Revealed hand" : "Hidden hand"}>
      {cards.map((id) => (
        <PlayingCard key={id} id={id} size="tiny" />
      ))}
    </span>
  );
}
