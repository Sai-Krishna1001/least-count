/**
 * Deterministic PRNG (mulberry32) and Fisher-Yates shuffle.
 *
 * The 32-bit state is serialisable, which lets the entire game state — including
 * the outcome of future reshuffles — be restored from a seed for replay.
 */

export function seedToState(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export interface RandomStep {
  readonly state: number;
  readonly value: number;
}

export function nextRandom(state: number): RandomStep {
  const t = (state + 0x6d2b79f5) >>> 0;
  let r = t;
  r = Math.imul(r ^ (r >>> 15), r | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return { state: t, value };
}

export interface ShuffleResult<T> {
  readonly items: T[];
  readonly state: number;
}

export function shuffle<T>(items: readonly T[], state: number): ShuffleResult<T> {
  const out = items.slice();
  let rng = state;
  for (let i = out.length - 1; i > 0; i--) {
    const step = nextRandom(rng);
    rng = step.state;
    const j = Math.floor(step.value * (i + 1));
    const a = out[i]!;
    const b = out[j]!;
    out[i] = b;
    out[j] = a;
  }
  return { items: out, state: rng };
}

export function randomInt(state: number, maxExclusive: number): { state: number; value: number } {
  const step = nextRandom(state);
  return { state: step.state, value: Math.floor(step.value * maxExclusive) };
}
