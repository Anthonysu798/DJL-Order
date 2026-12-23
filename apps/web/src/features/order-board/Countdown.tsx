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
    <div className="flex flex-col gap-1" data-urgent={c.urgent || undefined}>
      <span className={cn("text-[13px]", c.urgent ? "font-medium text-danger" : "text-ink-muted")}>{t(c.expired ? "board.card.timeUp" : "board.card.timeLeft")}</span>
      <span role="timer" aria-live="off" className={cn("m-tnum text-[32px] leading-none font-medium tracking-[-0.02em]", c.urgent ? "text-danger" : "text-ink")}>
        {formatElapsed(c.leftMs)}
      </span>
      {c.urgent && !c.expired ? <span className="sr-only" role="status">{t("board.card.urgent", { code })}</span> : null}
    </div>
  );
}
