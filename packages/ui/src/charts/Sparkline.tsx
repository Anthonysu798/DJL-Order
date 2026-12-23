// Stat-tile trend: de-emphasis line, current period dot in the series hue. Decorative beside its number,
// so it carries a text summary rather than its own hover layer (dataviz: bare stat tile).
export interface SparklineProps {
  readonly values: readonly number[];
  readonly summary: string;
  readonly width?: number;
  readonly height?: number;
}

export function Sparkline({ values, summary, width = 96, height = 28 }: SparklineProps) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const x = (i: number) => 2 + ((width - 6) * i) / (values.length - 1);
  const y = (v: number) => height - 4 - ((height - 8) * (v - min)) / span;
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = values.length - 1;
  return (
    <svg width={width} height={height} role="img" aria-label={summary} className="block shrink-0 overflow-visible">
      <path d={d} fill="none" className="stroke-ink-subtle" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last] ?? 0)} r={3.5} className="fill-series-1 stroke-surface" strokeWidth={2} />
    </svg>
  );
}
