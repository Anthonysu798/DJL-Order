// The five stages an order passes, with how many are at each one now: the same bars the order tickets use.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] as const;

export function OrderLine({ stages }: { readonly stages: LiveNumbers["stages"] }) {
  const t = useT();
  return (
    <section aria-labelledby="order-line" className="border-t border-line pt-4">
      <h2 id="order-line" className="font-display text-lg leading-6 font-medium text-ink">{t("tools.live.now")}</h2>
      <ol className="mt-4 grid grid-cols-5 gap-2 sm:gap-3">
        {STAGES.map((s) => (
          <li key={s} className="flex min-w-0 flex-col gap-2">
            <span className={cn("m-tnum font-display text-[32px] leading-none font-medium tracking-[-0.02em] sm:text-[44px]", stages[s] ? "text-ink" : "text-ink-subtle")}>{stages[s]}</span>
            <span aria-hidden className={cn("h-1 rounded-full", stages[s] ? "bg-accent" : "bg-line-strong")} />
            <span className="text-[13px] leading-tight break-words text-ink-muted sm:text-[15px]">{t(`tools.live.stage.${s}`)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
