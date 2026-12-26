// The last hour of one figure of one instance, as a small ink line (09 §11a). The width is always the whole hour, so an
// instance that started late or went silent covers only its part of it, and a missed sample is a gap in the line. The
// height starts at nothing, so a quiet processor looks quiet. The words are in `summary` and in the number above it.
import { HOUR_LINE, hourPath, type HourPoint } from "./hourPath.ts";

export interface HourLineProps {
  readonly points: readonly HourPoint[];
  /** The right edge: when the list was read. */
  readonly end: string;
  readonly summary: string;
  /** Still reporting: the last sample gets a solid dot. */
  readonly live: boolean;
}

export function HourLine({ points, end, summary, live }: HourLineProps) {
  if (points.length < 2) return null;
  const { width, height, base } = HOUR_LINE;
  const { path, last } = hourPath(points, new Date(end).getTime());
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary} className="block h-auto w-full max-w-30">
      <path d={`M0,${base}H${width}`} fill="none" className="stroke-line" strokeWidth={1} />
      <path d={path} fill="none" className="stroke-ink-subtle" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      {live && last ? <circle cx={last.x} cy={last.y} r={3} className="fill-ink" /> : null}
    </svg>
  );
}
