// Tooltip for the chart cursor: a dark tag that glides along with it, value first (strong), label second. Positioned in % of the plot so it scales.
import type { ReactNode } from "react";
import { cx } from "../primitives/index.ts";

export interface TooltipRow {
  readonly key: string;
  readonly value: ReactNode;
  readonly label: ReactNode;
  readonly swatch?: string;
}

export function ChartTooltip({ xPct, title, rows }: { readonly xPct: number; readonly title: ReactNode; readonly rows: readonly TooltipRow[] }) {
  const flip = xPct > 62;
  return (
    <div
      role="status"
      className={cx(
        "m-night pointer-events-none absolute top-1 z-10 min-w-32 rounded-sm border px-3.5 py-2.5 text-sm shadow-pop transition-[left,translate] duration-200 ease-[var(--ease-out)]",
        flip ? "-translate-x-[calc(100%+12px)]" : "translate-x-3",
      )}
      style={{ left: `${xPct}%` }}
    >
      <p className="mb-1 text-xs text-ink-subtle">{title}</p>
      {rows.map((r) => (
        <p key={r.key} className="flex items-center gap-2">
          {r.swatch ? <span aria-hidden className="size-2 rounded-full" style={{ background: r.swatch }} /> : null}
          <span className="m-tnum font-semibold text-ink">{r.value}</span>
          <span className="text-ink-subtle">{r.label}</span>
        </p>
      ))}
    </div>
  );
}
