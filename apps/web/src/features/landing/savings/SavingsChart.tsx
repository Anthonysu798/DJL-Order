// Twelve months, adding up. Grey is what a marketplace leaves, yellow what comes on top here. It grows once, when first seen.
"use client";
import { useLocale, useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { useEffect, useRef, useState } from "react";
import { chartTop, dollars, thousands, type Estimate } from "./estimate.ts";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const AXIS = "clamp(44px, 5cqi, 64px)";

function useGrowOnce() {
  const ref = useRef<HTMLDivElement>(null), [flat, setFlat] = useState(false);
  useEffect(() => {
    if (!ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let up: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver((seen) => { if (!seen.some((x) => x.isIntersecting)) return; watch.disconnect(); setFlat(true); up = setTimeout(() => { setFlat(false); }, 80); }, { threshold: 0.2 });
    watch.observe(ref.current);
    return () => { watch.disconnect(); clearTimeout(up); };
  }, []);
  return { ref, flat };
}

export function SavingsChart({ sums, orders, rate }: { readonly sums: Estimate; readonly orders: number; readonly rate: number }) {
  const t = useT(), locale = useLocale(), { ref, flat } = useGrowOnce(), [month, setMonth] = useState<number>(12);
  const top = chartTop(sums, orders), share = (kept: number) => (flat ? 0 : Math.round((kept * 10_000) / top) / 100);
  /** How much of a column stays empty above a bar. */
  const above = (kept: number) => `${100 - share(kept)}%`;
  const sum = (m: number) => t(sums.monthly >= 0 ? "landing.keep.sumMore" : "landing.keep.sumLess", { amount: dollars(Math.abs(sums.monthly * m), locale) });
  // The yellow bar starts a little under the top of the grey one, so no gap shows between their round corners.
  const foot = (m: number) => `${Math.max(0, share(Math.min(sums.there, sums.here) * orders * m) - 2.5)}%`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[18px] tabular-nums"><span>{t("landing.keep.after", { months: month })}</span><b className="font-semibold text-sun">{sum(month)}</b></div>
      <div className="relative h-[clamp(280px,29cqi,400px)]">
        <div aria-hidden className="absolute inset-0 flex flex-col justify-between text-[14px] text-[#a19e9a] tabular-nums"><span className="border-t border-seam pt-1">{thousands(top, locale)}</span><span className="border-t border-seam pt-1">{thousands(top / 2, locale)}</span><span className="border-t border-wire" /></div>
        <div ref={ref} role="group" aria-label={t("landing.keep.chart")} className={cn("absolute inset-y-0 right-0 flex gap-[clamp(3px,.6cqi,8px)]", flat && "flat")} style={{ left: AXIS }}>
          {MONTHS.map((m) => {
            const pick = () => { setMonth(m); }, wait = { transitionDelay: `${(m - 1) * 24}ms` };
            return (
              <button key={m} type="button" onMouseEnter={pick} onFocus={pick} onClick={pick} aria-label={t("landing.keep.month", { n: m, sum: sum(m) })} className={cn("col relative min-w-0 flex-1", m === month || month === 12 ? "" : "opacity-45")}>
                <span className="bar absolute inset-0 bg-sun" style={{ clipPath: `inset(${above(sums.here * orders * m)} 0 ${foot(m)} 0 round 5px)`, ...wait }} />
                <span className="bar absolute inset-0 bg-wire" style={{ clipPath: `inset(${above(sums.there * orders * m)} 0 0 0 round 5px)`, ...wait }} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex justify-between text-[15px] text-[#b5b2ae]" style={{ paddingLeft: AXIS }}><span>{t("landing.keep.first")}</span><span>{t("landing.keep.last")}</span></div>
      <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-[16px]">
        <span className="flex items-center gap-2"><span aria-hidden className="size-3.5 rounded-[4px] bg-wire" />{t("landing.keep.keptThere", { rate })}</span>
        <span className="flex items-center gap-2"><span aria-hidden className="size-3.5 rounded-[4px] bg-sun" />{t("landing.keep.keptHere")}</span>
      </div>
    </div>
  );
}
