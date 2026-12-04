import { describe, expect, it } from "vitest";
import { nextRandom, seedToState, shuffle } from "../src/index.js";

describe("deterministic rng", () => {
  it("maps a seed to a stable 32-bit state", () => {
    expect(seedToState("table-1")).toBe(seedToState("table-1"));
    expect(seedToState("table-1")).not.toBe(seedToState("table-2"));
    expect(seedToState("table-1")).toBeGreaterThanOrEqual(0);
    expect(seedToState("table-1")).toBeLessThan(2 ** 32);
  });

  it("produces values in [0, 1)", () => {
    let state = seedToState("range");
    for (let i = 0; i < 1000; i++) {
      const step = nextRandom(state);
      expect(step.value).toBeGreaterThanOrEqual(0);
      expect(step.value).toBeLessThan(1);
      state = step.state;
    }
  });

  it("shuffles deterministically from the same state", () => {
    const input = Array.from({ length: 108 }, (_, i) => i);
    const a = shuffle(input, seedToState("same"));
    const b = shuffle(input, seedToState("same"));
    expect(a.items).toEqual(b.items);
    expect(a.state).toBe(b.state);
  });

  it("produces a different order for a different state", () => {
    const input = Array.from({ length: 108 }, (_, i) => i);
    const a = shuffle(input, seedToState("a"));
    const b = shuffle(input, seedToState("b"));
    expect(a.items).not.toEqual(b.items);
  });

  it("never mutates the input or loses cards", () => {
    const input = Array.from({ length: 108 }, (_, i) => i);
    const snapshot = [...input];
    const result = shuffle(input, seedToState("mutate"));
    expect(input).toEqual(snapshot);
    expect([...result.items].sort((x, y) => x - y)).toEqual(snapshot);
  });
});
