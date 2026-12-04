import { describe, expect, it } from "vitest";
import {
  ALL_CARD_IDS,
  CARDS,
  cardPoints,
  getCard,
  handTotal,
  isCardId,
  buildDeck,
} from "../src/index.js";

describe("cards", () => {
  it("builds two decks plus four jokers", () => {
    expect(CARDS).toHaveLength(108);
    expect(new Set(ALL_CARD_IDS).size).toBe(108);
    expect(ALL_CARD_IDS.filter((id) => id.startsWith("joker-"))).toHaveLength(4);
    expect(new Set(buildDeck()).size).toBe(108);
  });

  it("assigns points exactly as the rules specify", () => {
    expect(cardPoints("d0-S-A")).toBe(1);
    expect(cardPoints("d1-H-2")).toBe(2);
    expect(cardPoints("d0-D-10")).toBe(10);
    expect(cardPoints("d1-C-J")).toBe(10);
    expect(cardPoints("d0-S-Q")).toBe(10);
    expect(cardPoints("d1-H-K")).toBe(10);
    expect(cardPoints("joker-0")).toBe(20);
  });

  it("totals a hand", () => {
    expect(handTotal(["d0-S-A", "d1-H-2", "d0-D-10", "joker-3"])).toBe(33);
    expect(handTotal([])).toBe(0);
  });

  it("recognises only valid card ids", () => {
    expect(isCardId("d0-S-A")).toBe(true);
    expect(isCardId("joker-3")).toBe(true);
    expect(isCardId("d2-S-A")).toBe(false);
    expect(isCardId("d0-X-A")).toBe(false);
    expect(isCardId("joker-4")).toBe(false);
    expect(isCardId("")).toBe(false);
  });

  it("throws for unknown cards", () => {
    expect(() => getCard("nope")).toThrow(/Unknown card id/);
    expect(() => cardPoints("nope")).toThrow(/Unknown card id/);
  });
});
