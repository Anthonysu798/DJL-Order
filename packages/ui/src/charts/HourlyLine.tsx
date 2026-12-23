// Orders per hour: one line in the accent. Only the current hour (and the one under the pointer) gets a dot.
"use client";
import { useLocale } from "@maple/i18n";
import { ChartTable } from "./ChartTable.tsx";
import { ChartTooltip } from "./ChartTooltip.tsx";
import { ReferenceLine } from "./ColumnChart.tsx";
import { compactTick, linearScale } from "./scale.ts";
import { useChartCursor } from "./useChartCursor.ts";
import { useWidth } from "./useWidth.ts";

export interface HourlyDatum { readonly label: string; readonly value: number | null }

export interface HourlyLineProps {
  readonly data: readonly HourlyDatum[];
  readonly title: string;
  readonly valueLabel: string;
  readonly nowIndex?: number;
  readonly reference?: { readonly value: number; readonly label: string };
  readonly height?: number;
  readonly tickEvery?: number;
}

const PAD = { top: 14, right: 12, bottom: 24, left: 28 };

export function HourlyLine({ data, title, valueLabel, nowIndex, reference, height = 168, tickEvery = 3 }: HourlyLineProps) {
  const locale = useLocale();
  const [ref, width] = useWidth<HTMLDivElement>();
  const peak = Math.max(1, ...data.map((d) => d.value ?? 0));
  const y = linearScale(Math.max(peak, reference?.value ?? 0), [height - PAD.bottom, PAD.top], 3);
  const step = (Math.max(width, 1) - PAD.left - PAD.right) / Math.max(data.length - 1, 1);
  const xOf = (i: number) => PAD.left + step * i;
  const cursor = useChartCursor(data.length, xOf, width);
  const active = cursor.index === null ? null : data[cursor.index];
  const path = data.reduce((acc, d, i) => (d.value === null ? acc : `${acc}${acc && data[i - 1]?.value != null ? "L" : "M"}${xOf(i)},${y(d.value)}`), "");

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
          {reference ? <ReferenceLine y={y(reference.value)} x1={PAD.left} x2={width - PAD.right} label={reference.label} /> : null}
          {cursor.index !== null ? <line x1={xOf(cursor.index)} x2={xOf(cursor.index)} y1={PAD.top} y2={height - PAD.bottom} className="stroke-line-strong" strokeWidth={1} /> : null}
          <path d={path} fill="none" className="stroke-series-1" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => {
            if (d.value === null) return null;
            if (i !== nowIndex && i !== cursor.index) return null;
            return (
              <circle key={d.label} cx={xOf(i)} cy={y(d.value)} r={5} className="fill-series-1 stroke-surface" strokeWidth={2} />
            );
          })}
          {data.map((d, i) => (i % tickEvery === 0 ? <text key={d.label} x={xOf(i)} y={height - 6} textAnchor="middle" className="m-tnum fill-ink-subtle text-[11px]">{d.label}</text> : null))}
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
