import type { BiomeId } from './types.ts';

/**
 * Hash an arbitrary seed string into a deterministic 32-bit unsigned integer (FNV-1a + avalanche).
 */
export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0 || 1;
}

/**
 * Deterministic Mulberry32 PRNG with explicit state serialization for lossless save/resume.
 */
export class SeededRNG {
  private state: number;

  constructor(seed: string | number) {
    this.state = typeof seed === 'number' ? seed >>> 0 || 1 : hashSeed(seed);
  }

  static fromState(state: number): SeededRNG {
    const rng = new SeededRNG(1);
    rng.state = state >>> 0 || 1;
    return rng;
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(state: number): void {
    this.state = state >>> 0 || 1;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Returns true with probability p. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Picks a random element from a non-empty array. */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Returns a shuffled shallow copy of arr. */
  shuffle<T>(arr: readonly T[]): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}

const BIOME_SEED_PREFIXES: Record<BiomeId, readonly string[]> = {
  emerald: ['VALE', 'GLEN', 'KEEP', 'OAKEN', 'BRIAR'],
  ashen: ['MOOR', 'ASHEN', 'EMBER', 'CINDER', 'DUSK'],
  frostpeak: ['PEAK', 'FROST', 'CRAG', 'RIME', 'GLACIER'],
};

/**
 * Generates a readable, memorable seed string like `VALE-4821` or `PEAK-1054`.
 */
export function generateReadableSeed(biome: BiomeId = 'emerald'): string {
  const prefixes = BIOME_SEED_PREFIXES[biome] ?? BIOME_SEED_PREFIXES.emerald;
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}
