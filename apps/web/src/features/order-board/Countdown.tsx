// Time left to accept a new order (specs/08 §4.3). In the last 60 s the figure turns danger and screen readers hear
// one polite warning; colour is never the only signal (the label changes too once time is up).
"use client";
import { formatElapsed, useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { acceptCountdown } from "./boardModel.ts";

export interface CountdownProps {
  readonly deadline: string;
  readonly nowMs: number;
  readonly code: string;
}

export function Countdown({ deadline, nowMs, code }: CountdownProps) {
  const t = useT();
  const c = acceptCountdown(deadline, nowMs);
  return (
    <div className="flex items-end justify-between gap-3" data-urgent={c.urgent || undefined}>
      <span className={cn("pb-1 text-sm", c.urgent ? "font-medium text-danger" : "text-ink-muted")}>{t(c.expired ? "board.card.timeUp" : "board.card.timeLeft")}</span>
      <span role="timer" aria-live="off" className={cn("m-figure text-[44px] tabular-nums", c.urgent ? "text-danger" : "text-ink")}>
        {formatElapsed(c.leftMs)}
      </span>
      {c.urgent && !c.expired ? <span className="sr-only" role="status">{t("board.card.urgent", { code })}</span> : null}
    </div>
  );
}
