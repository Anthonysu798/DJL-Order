// Minimal linear scales and "nice" ticks for the SVG charts. Pure functions, unit-tested.
export interface LinearScale {
  (value: number): number;
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
}

/** Rounds `max` up to a clean tick step (1, 2, 2.5, 5 × 10^n) so the axis reads 0 / 10 / 20, not 0 / 13 / 26. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1e6; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

export function linearScale(max: number, range: readonly [number, number], tickCount = 4): LinearScale {
  const ticks = niceTicks(max, tickCount);
  const top = ticks[ticks.length - 1] ?? 1;
  const [r0, r1] = range;
  const fn = ((v: number) => r0 + ((r1 - r0) * v) / top) as LinearScale;
  return Object.assign(fn, { domain: [0, top] as const, ticks });
}

/** Compact axis labels: full under 10,000, then 10K / 1.2M (dataviz marks spec). */
export function compactTick(value: number, locale: string): string {
  if (Math.abs(value) < 10_000) return new Intl.NumberFormat(locale).format(value);
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}
