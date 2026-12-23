// Columns over discrete slots (orders per hour). One hue; the current slot stands out, the rest step back. Behind every
// column runs a hatched track to the top of the scale, so an empty hour still reads as an hour. Optional dashed line for
// a comparison (e.g. the same day last week).
"use client";
import { useLocale } from "@maple/i18n";
import { useId } from "react";
import { cn } from "../primitives/index.ts";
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

const PAD = { top: 22, right: 4, bottom: 26, left: 30 };

export function ColumnChart({ data, title, valueLabel, highlightIndex, reference, height = 220, tickEvery = 3 }: ColumnChartProps) {
  const locale = useLocale();
  const hatch = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const max = Math.max(1, reference?.value ?? 0, ...data.map((d) => d.value ?? 0));
  const y = linearScale(max, [height - PAD.bottom, PAD.top], 3);
  const band = (Math.max(width, 1) - PAD.left - PAD.right) / Math.max(data.length, 1);
  const bar = Math.min(48, Math.max(4, band - Math.min(8, band * 0.25)));
  const round = Math.min(12, bar / 2);
  const xOf = (i: number) => PAD.left + band * i + band / 2;
  const cursor = useChartCursor(data.length, xOf, width);
  const active = cursor.index === null ? null : data[cursor.index];
  const floor = y(0);
  const top = y(y.ticks.at(-1) ?? 1);

  return (
    <figure ref={ref} className="relative" aria-label={title}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={title} className="block cursor-crosshair touch-pan-y" {...cursor.bind}>
          <defs>
            <pattern id={hatch} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={2} height={7} fill="var(--m-hatch)" /></pattern>
          </defs>
          {y.ticks.map((t) => <text key={t} x={PAD.left - 10} y={y(t)} dy="0.32em" textAnchor="end" className="m-tnum fill-ink-subtle text-[12px]">{compactTick(t, locale)}</text>)}
          {data.map((d, i) => {
            const at = d.value === null ? floor : y(d.value);
            const strong = highlightIndex === undefined || i === highlightIndex || i === cursor.index;
            return (
              <g key={d.label}>
                <rect x={xOf(i) - bar / 2} y={top} width={bar} height={floor - top} rx={round} fill={`url(#${hatch})`} />
                {d.value ? (
                  <rect x={xOf(i) - bar / 2} y={at} width={bar} height={floor - at} rx={Math.min(round, (floor - at) / 2)}
                    className={cn("m-grow-y fill-series-1 transition-opacity duration-200", strong ? "" : "opacity-45")} style={{ animationDelay: `${i * 28}ms` }} />
                ) : null}
                {i === highlightIndex && d.value ? <text x={xOf(i)} y={at - 7} textAnchor="middle" className="m-tnum fill-ink font-display text-[15px] font-medium">{d.value}</text> : null}
              </g>
            );
          })}
          {reference ? <ReferenceLine y={y(reference.value)} x1={PAD.left} x2={width - PAD.right} label={reference.label} /> : null}
          {data.map((d, i) => i % tickEvery === 0 ? <text key={d.label} x={xOf(i)} y={height - 6} textAnchor="middle" className="m-tnum fill-ink-subtle text-[12px]">{d.label}</text> : null)}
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

export function ReferenceLine({ y, x1, x2, label }: { readonly y: number; readonly x1: number; readonly x2: number; readonly label: string }) {
  return (
    <g>
      <line x1={x1} x2={x2} y1={y} y2={y} className="stroke-ink" strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round" />
      <text x={x2} y={y - 7} textAnchor="end" className="fill-ink-muted text-[12px]">{label}</text>
    </g>
  );
}
