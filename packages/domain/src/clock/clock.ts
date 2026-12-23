// Time is an input (AGENTS §7): domain code never reads the system clock. Core passes a Clock; tests pass a fixed one.
export interface Clock {
  now(): Date;
}

export interface TestClock extends Clock {
  /** Moves time forward (or back, with a negative value) by `ms` milliseconds. */
  advance(ms: number): void;
  set(iso: string): void;
}

/** A clock that only moves when told to. For tests and deterministic replays. */
export function fixedClock(iso: string): TestClock {
  let current = parseIso(iso);
  return {
    now: () => new Date(current),
    advance: (ms) => { current += ms; },
    set: (next) => { current = parseIso(next); },
  };
}

function parseIso(iso: string): number {
  // Require an explicit zone so "2026-12-21T18:00" can never mean local time on someone's laptop.
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(iso)) throw new Error(`clock time must include a zone: ${iso}`);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`invalid clock time: ${iso}`);
  return ms;
}

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
