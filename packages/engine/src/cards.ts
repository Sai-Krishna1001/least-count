export const SUITS = ["S", "H", "D", "C"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];

export const JOKER_POINTS = 20;
export const HAND_SIZE = 5;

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
  for (let i = 0; i < 4; i++) {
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

const CARD_ID_PATTERN = /^(?:d[01]-[SHDC]-(?:A|[2-9]|10|[JQK])|joker-[0-3])$/;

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

export function handTotal(cards: readonly string[]): number {
  return cards.reduce((sum, id) => sum + cardPoints(id), 0);
}

export function buildDeck(): string[] {
  return [...ALL_CARD_IDS];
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
  if (card.joker) return `Joker ${Number(id.slice("joker-".length)) + 1}, 20 points`;
  const suitNames: Record<Suit, string> = {
    S: "spades",
    H: "hearts",
    D: "diamonds",
    C: "clubs",
  };
  return `${card.rank} of ${suitNames[card.suit!]}, ${card.points} points`;
}
