// KPI tile (dataviz stat-tile contract): label, figure, change vs a named period. The figure rolls
// into place. Delta colour = direction × whether up is good, always with an arrow and the signed text.
import { ChevronDownIcon, ChevronUpIcon, Icon } from "../icons/index.ts";
import { cn } from "../primitives/index.ts";
import { RollingNumber } from "./RollingNumber.tsx";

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
    <div className="m-card m-glow m-lift m-reveal flex min-w-0 flex-col gap-3 p-4 sm:p-5">
      <p className="truncate text-sm text-ink-muted">{label}</p>
      <p className={cn("m-figure text-ink", compact ? "text-[38px]" : "text-[48px]")}><RollingNumber value={value} /></p>
      {delta ? (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px]">
          <span className={cn("inline-flex items-center gap-0.5 rounded-full py-0.5 pr-2 pl-1 font-medium", good === null ? "bg-sunken pl-2 text-ink-muted" : good ? "bg-success-wash text-success" : "bg-danger-wash text-danger")}>
            {delta.direction === "up" ? <Icon icon={ChevronUpIcon} size={14} /> : delta.direction === "down" ? <Icon icon={ChevronDownIcon} size={14} /> : null}
            <span className="m-tnum">{delta.text}</span>
          </span>
          <span className="text-ink-subtle">{delta.period}</span>
        </p>
      ) : footnote ? <p className="text-[13px] text-ink-subtle">{footnote}</p> : null}
    </div>
  );
}

/** A row of figures. */
export function StatRow({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-3 @3xl:grid-flow-col @3xl:grid-cols-none @3xl:auto-cols-fr @3xl:gap-4">{children}</div>
    </div>
  );
}
