// Distribution on one axis (accept times today): one dot per order, target as a dashed reference.
// Hover/arrow keys walk the dots in time order; the table view lists them all.
"use client";
import { ChartTable } from "./ChartTable.tsx";
import { ChartTooltip } from "./ChartTooltip.tsx";
import { useChartCursor } from "./useChartCursor.ts";
import { useWidth } from "./useWidth.ts";

export interface DotStripProps {
  readonly dots: ReadonlyArray<{ readonly key: string; readonly label: string; readonly value: number }>;
  readonly max: number;
  readonly title: string;
  readonly valueLabel: string;
  readonly format: (value: number) => string;
  readonly target?: { readonly value: number; readonly label: string };
}

const PAD = { left: 8, right: 8 };
const H = 76;

export function DotStrip({ dots, max, title, valueLabel, format, target }: DotStripProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const span = Math.max(width - PAD.left - PAD.right, 1);
  const xv = (v: number) => PAD.left + (span * Math.min(v, max)) / max;
  const xOf = (i: number) => xv(dots[i]?.value ?? 0);
  const cursor = useChartCursor(dots.length, xOf, width);
  const at = cursor.index;
  return (
    <figure ref={ref} className="relative" aria-label={title}>
      {width > 0 ? (
        <svg width={width} height={H} role="img" aria-label={title} className="block touch-pan-y" {...cursor.bind}>
          <line x1={PAD.left} x2={width - PAD.right} y1={H / 2 + 10} y2={H / 2 + 10} className="stroke-axis" strokeWidth={6} strokeLinecap="round" strokeDasharray="0.1 10" />
          {target ? <line x1={xv(target.value)} x2={xv(target.value)} y1={14} y2={H - 12} className="stroke-ink-subtle" strokeWidth={1.5} strokeDasharray="6 4" /> : null}
          {dots.map((d, i) => (
            <circle key={d.key} cx={xv(d.value)} cy={H / 2 + 10 - 8 - (i % 3) * 3} r={i === at ? 8 : 6}
              className={i === at ? "fill-series-1 stroke-surface" : "fill-series-1 stroke-surface opacity-80"} strokeWidth={2} style={{ transition: "r 200ms var(--ease-out)" }} />
          ))}
          <text x={PAD.left} y={H - 1} className="fill-ink-subtle text-[11px]">{format(0)}</text>
          <text x={width - PAD.right} y={H - 1} textAnchor="end" className="fill-ink-subtle text-[11px]">{format(max)}+</text>
          {target ? <text x={xv(target.value) + 6} y={11} className="fill-ink-subtle text-[11px]">{target.label}</text> : null}
        </svg>
      ) : <div style={{ height: H }} />}
      {at !== null && dots[at] && width > 0 ? <ChartTooltip xPct={(xOf(at) / width) * 100} title={dots[at].label} rows={[{ key: "v", value: format(dots[at].value), label: valueLabel }]} /> : null}
      <ChartTable caption={title} columns={["", valueLabel]} rows={dots.map((d) => [d.label, format(d.value)] as const)} />
    </figure>
  );
}
