// A name, dots, an amount: how a printed menu and a guest check set money. The amount arrives formatted; nothing is
// added up here (AGENTS §5 Money). Use inside a <dl>.
import type { ReactNode } from "react";
import { cn } from "./cx.ts";

export interface AmountRowProps {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly note?: ReactNode;
  /** The one that matters: the total. */
  readonly strong?: boolean;
  readonly className?: string;
}

export function AmountRow({ label, value, note, strong = false, className }: AmountRowProps) {
  return (
    <div className={cn("flex items-baseline gap-2", strong ? "pt-3 text-ink" : "py-1.5 text-[15px] text-ink-muted", className)}>
      <dt className="min-w-0 flex-1">
        <span className={cn("m-leader", strong && "font-display text-lg font-medium in-[.m-plain]:font-bold")}>{label}</span>
        {note ? <span className="mt-0.5 block pr-6 text-sm text-ink-subtle">{note}</span> : null}
      </dt>
      <dd className={cn("m-tnum shrink-0 text-ink", strong && "font-display text-[28px] leading-none font-medium in-[.m-plain]:font-bold")}>{value}</dd>
    </div>
  );
}
