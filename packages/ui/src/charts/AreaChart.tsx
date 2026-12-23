// Single-series trend (e.g. net sales by day): 2px line + 10% wash, crosshair + tooltip, end value labelled.
"use client";
import { useLocale } from "@maple/i18n";
import { ChartTable } from "./ChartTable.tsx";
import { ChartTooltip } from "./ChartTooltip.tsx";
import { compactTick, linearScale } from "./scale.ts";
import { useChartCursor } from "./useChartCursor.ts";
import { useWidth } from "./useWidth.ts";

export interface AreaChartProps {
  readonly points: ReadonlyArray<{ readonly label: string; readonly value: number }>;
  readonly title: string;
  readonly valueLabel: string;
  readonly format?: (value: number) => string;
  readonly height?: number;
  readonly tickEvery?: number;
}

const PAD = { top: 16, right: 12, bottom: 24, left: 44 };

export function AreaChart({ points, title, valueLabel, format = String, height = 200, tickEvery = 7 }: AreaChartProps) {
  const locale = useLocale();
  const [ref, width] = useWidth<HTMLDivElement>();
  const max = Math.max(1, ...points.map((p) => p.value));
  const y = linearScale(max, [height - PAD.bottom, PAD.top]);
  const span = Math.max(width - PAD.left - PAD.right, 1);
  const xOf = (i: number) => PAD.left + (points.length <= 1 ? span / 2 : (span * i) / (points.length - 1));
  const cursor = useChartCursor(points.length, xOf, width);
  const line = points.map((p, i) => `${i ? "L" : "M"}${xOf(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const area = points.length ? `${line}L${xOf(points.length - 1)},${y(0)}L${xOf(0)},${y(0)}Z` : "";
  const last = points.length - 1;
  const at = cursor.index ?? null;

  return (
    <figure ref={ref} className="relative" aria-label={title}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={title} className="block cursor-crosshair touch-pan-y" {...cursor.bind}>
          {y.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-grid" />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="m-tnum fill-ink-subtle text-[11px]">{compactTick(t, locale)}</text>
            </g>
          ))}
          <path d={area} className="fill-series-1" opacity={0.1} />
          <path d={line} fill="none" className="stroke-series-1" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => i % tickEvery === 0 ? <text key={p.label} x={xOf(i)} y={height - 6} textAnchor="middle" className="fill-ink-subtle text-[11px]">{p.label}</text> : null)}
          {at !== null ? <line x1={xOf(at)} x2={xOf(at)} y1={PAD.top} y2={y(0)} className="stroke-line-strong" /> : null}
          {last >= 0 ? <circle cx={xOf(at ?? last)} cy={y(points[at ?? last]?.value ?? 0)} r={4} className="fill-series-1 stroke-surface" strokeWidth={2} /> : null}
          <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} className="stroke-axis" />
        </svg>
      ) : <div style={{ height }} />}
      {at !== null && points[at] && width > 0 ? (
        <ChartTooltip xPct={(xOf(at) / width) * 100} title={points[at].label} rows={[{ key: "v", value: format(points[at].value), label: valueLabel }]} />
      ) : null}
      <ChartTable caption={title} columns={["", valueLabel]} rows={points.map((p) => [p.label, format(p.value)] as const)} />
    </figure>
  );
}
