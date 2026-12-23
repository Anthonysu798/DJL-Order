// KPI tile (dataviz stat-tile contract): label, figure, change vs a named period. Numbers only: no sparkline,
// no icon, no box. Delta colour = direction × whether up is good, always with an arrow and the signed text.
import { ChevronDownIcon, ChevronUpIcon, Icon } from "../icons/index.ts";
import { cn } from "../primitives/index.ts";

export interface StatTileProps {
  readonly label: string;
  readonly value: string;
  readonly delta?: { readonly text: string; readonly direction: "up" | "down" | "flat"; readonly upIsGood?: boolean; readonly period: string };
  readonly footnote?: string;
  /** Smaller figure, for a row that must fit above the fold. */
  readonly compact?: boolean;
}

export function StatTile({ label, value, delta, footnote, compact = false }: StatTileProps) {
  const good = delta && delta.direction !== "flat" ? (delta.direction === "up") === (delta.upIsGood ?? true) : null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="truncate text-sm text-ink-subtle">{label}</p>
      <p className={cn("m-tnum font-display leading-none font-medium tracking-[-0.02em] text-ink", compact ? "text-[28px]" : "text-[36px]")}>{value}</p>
      {delta ? (
        <p className="flex flex-wrap items-center gap-x-1 text-[13px]">
          <span className={cn("inline-flex items-center gap-0.5 font-medium", good === null ? "text-ink-muted" : good ? "text-success" : "text-danger")}>
            {delta.direction === "up" ? <Icon icon={ChevronUpIcon} size={14} /> : delta.direction === "down" ? <Icon icon={ChevronDownIcon} size={14} /> : null}
            <span className="m-tnum">{delta.text}</span>
          </span>
          <span className="text-ink-subtle">{delta.period}</span>
        </p>
      ) : footnote ? <p className="text-[13px] text-ink-subtle">{footnote}</p> : null}
    </div>
  );
}

/** A row of figures under one hairline. */
export function StatRow({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-x-6 gap-y-6 border-t border-line pt-4 @3xl:grid-cols-4">{children}</div>
    </div>
  );
}
