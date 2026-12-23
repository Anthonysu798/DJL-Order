// Seeded pseudo-random generator for property tests (no dependency, fully reproducible: print the seed on failure).
// Not for anything security-related: use node:crypto there.
export interface Rng {
  readonly seed: number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  bigint(min: bigint, max: bigint): bigint;
  pick<T>(items: readonly T[]): T;
  bool(probabilityTrue?: number): boolean;
  shuffle<T>(items: readonly T[]): T[];
}

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    seed,
    int,
    bigint: (min, max) => min + BigInt(int(0, Number(max - min))),
    pick: (items) => {
      const item = items[int(0, items.length - 1)];
      if (item === undefined) throw new Error("pick from an empty list");
      return item;
    },
    bool: (p = 0.5) => next() < p,
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j] as (typeof out)[number], out[i] as (typeof out)[number]];
      }
      return out;
    },
  };
}

/** Runs `check` for `runs` seeds; a failure message names the seed so it can be replayed. */
export function forAll(runs: number, check: (r: Rng) => void, firstSeed = 20_261_221): void {
  for (let i = 0; i < runs; i++) {
    const r = rng(firstSeed + i);
    try {
      check(r);
    } catch (error) {
      throw new Error(`property failed for seed ${r.seed}: ${(error as Error).message}`, { cause: error });
    }
  }
}
