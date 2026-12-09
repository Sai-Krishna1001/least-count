import { describe, expect, it } from "vitest";
import {
  ALL_CARD_IDS,
  CARDS,
  DECK_SIZE,
  HAND_SIZE,
  SHOW_MAX_TOTAL,
  buildDeck,
  cardPoints,
  cardRank,
  cardsOfRank,
  droppableRanks,
  getCard,
  handTotal,
  isCardId,
  isLegalDropSelection,
  rankGroups,
} from "../src/index.js";

describe("cards", () => {
  it("builds two decks plus two jokers", () => {
    expect(CARDS).toHaveLength(106);
    expect(DECK_SIZE).toBe(106);
    expect(new Set(ALL_CARD_IDS).size).toBe(106);
    expect(ALL_CARD_IDS.filter((id) => id.startsWith("joker-"))).toHaveLength(2);
    expect(new Set(buildDeck()).size).toBe(106);
  });

  it("uses the frozen rules v3 constants", () => {
    expect(HAND_SIZE).toBe(13);
    expect(SHOW_MAX_TOTAL).toBe(10);
  });

  it("assigns points exactly as the rules specify", () => {
    expect(cardPoints("d0-S-A")).toBe(1);
    expect(cardPoints("d1-H-2")).toBe(2);
    expect(cardPoints("d0-D-10")).toBe(10);
    expect(cardPoints("d1-C-J")).toBe(10);
    expect(cardPoints("d0-S-Q")).toBe(10);
    expect(cardPoints("d1-H-K")).toBe(10);
    expect(cardPoints("joker-0")).toBe(0);
    expect(cardPoints("joker-1")).toBe(0);
  });

  it("totals a hand and treats jokers as zero", () => {
    expect(handTotal(["d0-S-A", "d1-H-2", "d0-D-10", "joker-1"])).toBe(13);
    expect(handTotal([])).toBe(0);
  });

  it("groups cards by rank and finds droppable sets of three", () => {
    const hand = ["d0-S-7", "d0-H-7", "d1-D-7", "d1-C-7", "d0-S-A", "joker-0"];
    expect(cardsOfRank(hand, "7")).toHaveLength(4);
    expect(cardRank("d1-C-7")).toBe("7");
    expect(cardRank("joker-0")).toBeNull();
    expect(rankGroups(hand).get("7")).toHaveLength(4);
    expect(droppableRanks(hand)).toEqual(["7"]);
    expect(droppableRanks(["d0-S-7", "d0-H-7"])).toEqual([]);
  });

  it("accepts only single cards, same-rank groups and all-joker groups as drops", () => {
    expect(isLegalDropSelection(["d0-S-9"])).toBe(true);
    expect(isLegalDropSelection(["joker-0"])).toBe(true);
    expect(isLegalDropSelection(["d0-S-9", "d0-H-9"])).toBe(true);
    expect(isLegalDropSelection(["d0-S-9", "d1-D-9", "d0-C-9"])).toBe(true);
    expect(isLegalDropSelection(["joker-0", "joker-1"])).toBe(true);
    expect(isLegalDropSelection(["d0-S-9", "d0-H-8"])).toBe(false);
    expect(isLegalDropSelection(["d0-S-9", "joker-0"])).toBe(false);
    expect(isLegalDropSelection([])).toBe(false);
  });

  it("recognises only valid card ids", () => {
    expect(isCardId("d0-S-A")).toBe(true);
    expect(isCardId("joker-1")).toBe(true);
    expect(isCardId("d2-S-A")).toBe(false);
    expect(isCardId("d0-X-A")).toBe(false);
    expect(isCardId("joker-2")).toBe(false);
    expect(isCardId("")).toBe(false);
  });

  it("throws for unknown cards", () => {
    expect(() => getCard("nope")).toThrow(/Unknown card id/);
    expect(() => cardPoints("nope")).toThrow(/Unknown card id/);
  });
});
