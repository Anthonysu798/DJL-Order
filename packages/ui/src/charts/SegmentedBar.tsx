// One whole split into ≤ 6 parts, read at a glance (channel mix: ChatGPT / Claude / Web). The dataviz skill
// replaces the donut with this "tall segmented bar": share printed in each block where it fits, legend names
// the parts, every part's name/amount/share on hover and focus, and a table view.
"use client";
import { formatPercent, useLocale, useT } from "@maple/i18n";
import { useState } from "react";
import { ChartTable } from "./ChartTable.tsx";

export interface Segment { readonly key: string; readonly label: string; readonly value: number; readonly display?: string }

/** Fixed slot order: colour follows the entity, never its rank (validated 3-slot palette, see styles.css). */
const SLOT = ["var(--m-series-1)", "var(--m-series-2)", "var(--m-series-3)"] as const;
const INK = ["var(--m-on-series-1)", "var(--m-on-series-2)", "var(--m-on-series-3)"] as const; // label ink per fill, per theme

export function SegmentedBar({ segments, title, valueLabel }: { readonly segments: readonly Segment[]; readonly title: string; readonly valueLabel: string }) {
  const locale = useLocale();
  const t = useT();
  const [hover, setHover] = useState<string | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const share = (v: number) => (total > 0 ? v / total : 0);
  const shown = segments.slice(0, SLOT.length);

  return (
    <figure aria-label={title}>
      <div className="flex h-16 w-full gap-1" role="list" aria-label={title}>
        {total === 0 ? <div className="m-hatch h-full w-full rounded-sm bg-sunken" /> : shown.map((s, i) => s.value > 0 ? (
          <div
            key={s.key} role="listitem" tabIndex={0}
            aria-label={t("common.chartSegment", { label: s.label, value: s.display ?? s.value, unit: valueLabel, share: formatPercent(share(s.value), locale) })}
            onPointerEnter={() => setHover(s.key)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(s.key)} onBlur={() => setHover(null)}
            className="m-grow-x relative flex h-full min-w-2 items-end rounded-sm px-3 pb-2 text-[17px] font-medium transition-[filter,flex-grow] duration-300 ease-[var(--ease-out)] focus-visible:rounded-sm"
            style={{ flexGrow: hover === s.key ? s.value * 1.18 : s.value, flexBasis: 0, background: SLOT[i], color: INK[i], filter: hover && hover !== s.key ? "saturate(0.5) opacity(0.6)" : undefined }}
          >
            {share(s.value) >= 0.12 ? <span className="m-tnum font-display">{formatPercent(share(s.value), locale)}</span> : null}
          </div>
        ) : null)}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {shown.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2 text-ink-muted">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: SLOT[i] }} />
            <span>{s.label}</span>
            <span className="m-tnum text-ink">{s.display ?? s.value}</span>
          </li>
        ))}
      </ul>
      <ChartTable caption={title} columns={["", valueLabel, "%"]} rows={shown.map((s) => [s.label, s.display ?? s.value, formatPercent(share(s.value), locale)] as const)} />
    </figure>
  );
}
