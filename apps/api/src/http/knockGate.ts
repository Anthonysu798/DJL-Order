// Courier companies call an address of ours that says which restaurant's secret to open, so a call costs a database read
// before it can be proved. This keeps strangers from spending those reads (RT-080): an address whose calls keep being
// refused is answered 429 without one, for the rest of the minute. A restaurant account that has proved a call keeps
// getting through from an address others misuse, because one company's servers speak for many restaurants.
// In memory, per process: it protects this process's few connections and is worth nothing after a restart.
const WINDOW_MS = 60_000;
const REFUSED_MAX = 20;
/** Far more than one minute of honest traffic; past it the oldest entries make room, so filling it shuts nobody out. */
const KEPT_MAX = 10_000;

export interface KnockGate {
  /** True: answer 429 and read nothing. */
  shut(from: string, account: string): boolean;
  /** Whether a call that was let in came with the right secret. */
  answered(from: string, account: string, proved: boolean): void;
}

export function knockGate(clock: { now(): Date }): KnockGate {
  let window = -1;
  const refused = new Map<string, number>();
  const proven = new Set<string>();
  const roll = (): void => {
    const now = Math.floor(clock.now().getTime() / WINDOW_MS);
    if (now !== window) { window = now; refused.clear(); }
  };
  const over = (key: string): boolean => (refused.get(key) ?? 0) >= REFUSED_MAX;
  const makeRoom = (kept: Map<string, unknown> | Set<string>): void => {
    const oldest = kept.size >= KEPT_MAX ? kept.keys().next().value : undefined;
    if (oldest !== undefined) kept.delete(oldest);
  };
  const count = (key: string): void => { if (!refused.has(key)) makeRoom(refused); refused.set(key, (refused.get(key) ?? 0) + 1); };
  return {
    shut(from, account) {
      roll();
      return over(`${from} ${account}`) || (over(from) && !proven.has(account));
    },
    answered(from, account, proved) {
      roll();
      if (!proved) { count(from); count(`${from} ${account}`); return; }
      if (!proven.has(account)) makeRoom(proven);
      proven.add(account);
    },
  };
}
