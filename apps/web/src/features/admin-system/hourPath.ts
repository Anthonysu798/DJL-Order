// Where the small line of the last hour goes (09 §11a): time across, the figure upwards from nothing. Plain functions.
export interface HourPoint {
  readonly at: string;
  /** How long this sample covers; a longer wait since the one before means a sample was lost. */
  readonly interval_s: number;
  readonly value: number;
}

export const HOUR_LINE = { width: 120, height: 28, base: 26 } as const;
const TOP = 4;
const EDGE = 4;
const HOUR_MS = 3_600_000;
/** Samples are never exactly a minute apart. */
const SLACK_MS = 30_000;

export function hourPath(points: readonly HourPoint[], endMs: number): { readonly path: string; readonly last: { readonly x: number; readonly y: number } | null } {
  const max = Math.max(0, ...points.map((p) => p.value));
  const places = points.map((p) => {
    const at = new Date(p.at).getTime();
    const share = Math.min(1, Math.max(0, 1 - (endMs - at) / HOUR_MS));
    return { at, covers: p.interval_s * 1_000, x: EDGE + share * (HOUR_LINE.width - 2 * EDGE), y: max > 0 ? HOUR_LINE.base - (p.value / max) * (HOUR_LINE.base - TOP) : HOUR_LINE.base };
  });
  const path = places.map((p, i) => {
    const before = places[i - 1];
    const joined = before !== undefined && p.at - before.at <= p.covers + SLACK_MS;
    const place = `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    return joined ? `L${place}` : `M${place}h0`; // h0: a sample alone between two gaps is still a dot
  }).join("");
  const last = places.at(-1);
  return { path, last: last ? { x: Number(last.x.toFixed(1)), y: Number(last.y.toFixed(1)) } : null };
}
