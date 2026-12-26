// Courier companies call an address of ours that says which restaurant's secret to open, so a call costs a database read
// before it can be proved. This keeps strangers from spending those reads (RT-080): an address whose calls keep being
// refused is answered 429 without one, for the rest of the minute. A restaurant account that has proved a call keeps
// getting through from an address others misuse, because one company's servers speak for many restaurants.
// In memory, per process: it protects this process's few connections and is worth nothing after a restart.
const WINDOW_MS = 60_000;
const REFUSED_MAX = 20;
/** Far more than one minute of honest traffic; past it the oldest entries make room, so filling it shuts nobody out. */
const KEPT_MAX = 10_000;

/** A proved account's calls under way at the same time: a busy evening, not a flood. Refused, it gets no more than anybody. */
const PROVEN_AT_ONCE = 200;

export interface KnockGate {
  /** Null: answer 429 and read nothing. Otherwise the call is let in and counts against its address until it is answered, so
   *  a burst sent all at once is counted like one sent in turn. Call `done` exactly once, whatever happened. */
  enter(from: string, account: string): { done(outcome: "PROVED" | "REFUSED" | "UNKNOWN"): void } | null;
}

export function knockGate(clock: { now(): Date }): KnockGate {
  let window = -1;
  let counted = new Map<string, number>();
  const proven = new Set<string>();
  const roll = (): void => {
    const now = Math.floor(clock.now().getTime() / WINDOW_MS);
    if (now !== window) { window = now; counted = new Map(); }
  };
  const over = (key: string, max: number): boolean => (counted.get(key) ?? 0) >= max;
  const makeRoom = (kept: Map<string, unknown> | Set<string>): void => {
    const oldest = kept.size >= KEPT_MAX ? kept.keys().next().value : undefined;
    if (oldest !== undefined) kept.delete(oldest);
  };
  const count = (key: string): void => { if (!counted.has(key)) makeRoom(counted); counted.set(key, (counted.get(key) ?? 0) + 1); };
  return {
    enter(from, account) {
      roll();
      const known = proven.has(account);
      const own = `${from} ${account}`;
      const wrong = `${own} refused`;
      if (over(wrong, REFUSED_MAX) || over(own, known ? PROVEN_AT_ONCE : REFUSED_MAX) || (!known && over(from, REFUSED_MAX))) return null;
      const keys = known ? [own] : [from, own];
      keys.forEach(count);
      const mine = counted; // a call that outlives its minute gives nothing back to the next one
      return {
        done(outcome) {
          if (outcome === "REFUSED" && mine === counted) count(wrong);
          if (outcome !== "REFUSED" || known) for (const key of keys) { const n = mine.get(key); if (n !== undefined) mine.set(key, Math.max(0, n - 1)); }
          if (outcome !== "PROVED") return;
          if (!proven.has(account)) makeRoom(proven);
          proven.add(account);
        },
      };
    },
  };
}
