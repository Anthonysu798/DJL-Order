// How far along an order is: one short bar per step, words underneath. Done and current steps are filled, the rest are
// hatched; an order that ended early shows where it stopped.
import { cn } from "./cx.ts";

export interface RouteStop { readonly key: string; readonly label: string }

export interface RouteStripProps {
  readonly stops: readonly RouteStop[];
  readonly current: string;
  /** Order ended early (rejected, missed, cancelled): label shown at the current step. */
  readonly ended?: string;
  readonly label: string;
  readonly className?: string;
}

export function RouteStrip({ stops, current, ended, label, className }: RouteStripProps) {
  const at = Math.max(0, stops.findIndex((s) => s.key === current));
  return (
    // Equal steps, but never narrower than the longest word: five on a ticket would run into each other.
    <ol aria-label={label} className={cn("grid items-start gap-1", className)} style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(min-content, 1fr))` }}>
      {stops.map((s, i) => {
        const state = i < at ? "passed" : i === at ? (ended ? "ended" : "here") : "ahead";
        const now = state === "here" || state === "ended";
        return (
          <li key={s.key} aria-current={state === "here" ? "step" : undefined} className="flex flex-col gap-2">
            <span aria-hidden className={cn("h-2 rounded-full transition-colors duration-300", state === "ended" ? "m-red" : state === "ahead" ? "m-hatch bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)]" : "m-heat-x m-grow-x")} />
            <span className={cn("pr-1 text-xs leading-tight", now ? "font-medium text-ink" : "text-ink-subtle")}>{state === "ended" ? ended : s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
