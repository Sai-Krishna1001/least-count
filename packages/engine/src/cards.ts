export const SUITS = ["S", "H", "D", "C"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];

/** Jokers are worth nothing and have no wild power. */
export const JOKER_POINTS = 0;
/** Every player starts a round with thirteen cards. */
export const HAND_SIZE = 13;
/** Only a hand at or below this total may show. */
export const SHOW_MAX_TOTAL = 10;
/** Two standard decks plus two printed jokers. */
export const DECK_SIZE = 106;

export interface CardDefinition {
  readonly id: string;
  readonly deck: 0 | 1 | -1;
  readonly suit: Suit | null;
  readonly rank: Rank | null;
  readonly points: number;
  readonly joker: boolean;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};

function rankPoints(rank: Rank): number {
  if (rank === "A") return 1;
  if (rank === "J" || rank === "Q" || rank === "K") return 10;
  return Number(rank);
}

function buildCards(): CardDefinition[] {
  const cards: CardDefinition[] = [];
  for (const deck of [0, 1] as const) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({
          id: `d${deck}-${suit}-${rank}`,
          deck,
          suit,
          rank,
          points: rankPoints(rank),
          joker: false,
        });
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    cards.push({
      id: `joker-${i}`,
      deck: -1,
      suit: null,
      rank: null,
      points: JOKER_POINTS,
      joker: true,
    });
  }
  return cards;
}

export const CARDS: readonly CardDefinition[] = Object.freeze(buildCards());
export const CARD_BY_ID: ReadonlyMap<string, CardDefinition> = new Map(
  CARDS.map((card) => [card.id, card]),
);
export const ALL_CARD_IDS: readonly string[] = Object.freeze(CARDS.map((card) => card.id));

const CARD_ID_PATTERN = /^(?:d[01]-[SHDC]-(?:A|[2-9]|10|[JQK])|joker-[01])$/;

export function isCardId(value: unknown): value is string {
  return typeof value === "string" && CARD_ID_PATTERN.test(value);
}

export function getCard(id: string): CardDefinition {
  const card = CARD_BY_ID.get(id);
  if (!card) throw new Error(`Unknown card id: ${id}`);
  return card;
}

export function cardPoints(id: string): number {
  return getCard(id).points;
}

export function cardRank(id: string): Rank | null {
  return getCard(id).rank;
}

export function isJoker(id: string): boolean {
  return getCard(id).joker;
}

export function handTotal(cards: readonly string[]): number {
  return cards.reduce((sum, id) => sum + cardPoints(id), 0);
}

export function buildDeck(): string[] {
  return [...ALL_CARD_IDS];
}

/** All cards in a hand that share a rank. Jokers never match a rank. */
export function cardsOfRank(cards: readonly string[], rank: Rank): string[] {
  return cards.filter((id) => cardRank(id) === rank);
}

export function rankGroups(cards: readonly string[]): Map<Rank, string[]> {
  const groups = new Map<Rank, string[]>();
  for (const id of cards) {
    const rank = cardRank(id);
    if (rank === null) continue;
    const group = groups.get(rank);
    if (group) group.push(id);
    else groups.set(rank, [id]);
  }
  return groups;
}

/** Ranks held at least `minimum` times. */
export function droppableRanks(cards: readonly string[], minimum = 3): Rank[] {
  return [...rankGroups(cards).entries()]
    .filter(([, group]) => group.length >= minimum)
    .map(([rank]) => rank);
}

/**
 * A legal drop is one card of any kind, or a group of two or more cards that
 * all share one rank (or are all jokers).
 */
export function isLegalDropSelection(selected: readonly string[]): boolean {
  if (selected.length === 0) return false;
  if (selected.length === 1) return true;
  if (selected.every((id) => isJoker(id))) return true;
  const rank = cardRank(selected[0]!);
  if (rank === null) return false;
  return selected.every((id) => cardRank(id) === rank);
}

export function cardSuitSymbol(id: string): string {
  const card = getCard(id);
  return card.suit ? SUIT_SYMBOLS[card.suit] : "★";
}

export function cardIsRed(id: string): boolean {
  const card = getCard(id);
  return card.suit === "H" || card.suit === "D";
}

export function cardLabel(id: string): string {
  const card = getCard(id);
  if (card.joker) return `Joker ${Number(id.slice("joker-".length)) + 1}`;
  return `${card.rank}${cardSuitSymbol(id)}`;
}

export function cardAriaLabel(id: string): string {
  const card = getCard(id);
  if (card.joker) return `Joker ${Number(id.slice("joker-".length)) + 1}, 0 points`;
  const suitNames: Record<Suit, string> = {
    S: "spades",
    H: "hearts",
    D: "diamonds",
    C: "clubs",
  };
  return `${card.rank} of ${suitNames[card.suit!]}, ${card.points} points`;
}
