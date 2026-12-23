// Columns over discrete slots (orders per hour). One hue; the current slot is emphasised, the rest muted
// (dataviz "emphasis" form). Optional dashed reference line (e.g. same day last week average).
"use client";
import { useLocale } from "@maple/i18n";
import { ChartTable } from "./ChartTable.tsx";
import { ChartTooltip } from "./ChartTooltip.tsx";
import { compactTick, linearScale } from "./scale.ts";
import { useChartCursor } from "./useChartCursor.ts";
import { useWidth } from "./useWidth.ts";

export interface ColumnDatum { readonly label: string; readonly value: number | null }

export interface ColumnChartProps {
  readonly data: readonly ColumnDatum[];
  readonly title: string;
  readonly valueLabel: string;
  readonly highlightIndex?: number;
  readonly reference?: { readonly value: number; readonly label: string };
  readonly height?: number;
  readonly tickEvery?: number;
}

const PAD = { top: 12, right: 8, bottom: 24, left: 34 };

export function ColumnChart({ data, title, valueLabel, highlightIndex, reference, height = 200, tickEvery = 3 }: ColumnChartProps) {
  const locale = useLocale();
  const [ref, width] = useWidth<HTMLDivElement>();
  const max = Math.max(1, reference?.value ?? 0, ...data.map((d) => d.value ?? 0));
  const y = linearScale(max, [height - PAD.bottom, PAD.top]);
  const band = (Math.max(width, 1) - PAD.left - PAD.right) / Math.max(data.length, 1);
  const bar = Math.min(24, Math.max(3, band - 2));
  const xOf = (i: number) => PAD.left + band * i + band / 2;
  const cursor = useChartCursor(data.length, xOf, width);
  const active = cursor.index === null ? null : data[cursor.index];

  return (
    <figure ref={ref} className="relative" aria-label={title}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={title} className="block cursor-crosshair touch-pan-y" {...cursor.bind}>
          {y.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-grid" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="m-tnum fill-ink-subtle text-[11px]">{compactTick(t, locale)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            if (d.value === null) return null;
            const top = y(d.value);
            const h = Math.max(0, y(0) - top);
            const emph = highlightIndex === undefined || i === highlightIndex || i === cursor.index;
            return <path key={d.label} d={roundTop(xOf(i) - bar / 2, top, bar, h, Math.min(4, h))} className={emph ? "fill-series-1" : "fill-series-1 opacity-35"} />;
          })}
          {reference ? <ReferenceLine y={y(reference.value)} x1={PAD.left} x2={width - PAD.right} label={reference.label} /> : null}
          {data.map((d, i) => i % tickEvery === 0 ? <text key={d.label} x={xOf(i)} y={height - 6} textAnchor="middle" className="m-tnum fill-ink-subtle text-[11px]">{d.label}</text> : null)}
          <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} className="stroke-axis" strokeWidth={1} />
        </svg>
      ) : <div style={{ height }} />}
      {active && cursor.index !== null && width > 0 ? (
        <ChartTooltip xPct={(xOf(cursor.index) / width) * 100} title={active.label}
          rows={[{ key: "v", value: active.value ?? "—", label: valueLabel }, ...(reference ? [{ key: "r", value: reference.value, label: reference.label }] : [])]} />
      ) : null}
      <ChartTable caption={title} columns={["", valueLabel]} rows={data.map((d) => [d.label, d.value ?? "—"] as const)} />
    </figure>
  );
}

/** A column with 4px rounded data-end, square at the baseline (dataviz marks spec). */
function roundTop(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return "";
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function ReferenceLine({ y, x1, x2, label }: { readonly y: number; readonly x1: number; readonly x2: number; readonly label: string }) {
  return (
    <g>
      <line x1={x1} x2={x2} y1={y} y2={y} className="stroke-ink-subtle" strokeWidth={1.5} strokeDasharray="6 4" />
      <text x={x2} y={y - 5} textAnchor="end" className="fill-ink-subtle text-[11px]">{label}</text>
    </g>
  );
}
