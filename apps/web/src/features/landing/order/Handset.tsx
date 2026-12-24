// The customer's phone: our own drawing of a phone, standing in front of the tablet.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { MARKS } from "../assistants.ts";
import { FEE_CENTS, itemKey, lineCount, type SampleOrder } from "./sampleOrders.ts";
import type { RunState } from "./useOrderRun.ts";
import { FRAME, SIDE_BUTTON } from "./metal.ts";

const STATUS = ["sent", "making", "ready", "gone"] as const;
const FILL = [0.12, 0.45, 0.8, 1] as const;
const READY_AT = "7:05";
interface Part { readonly order: SampleOrder; readonly run: RunState }

/** What the phone says now. The tablet repeats it where the phone is not beside it. */
export function useStatus({ order, run }: Part): { readonly says: string; readonly more: string } {
  const t = useT(), locale = useLocale(), key = STATUS[run.step];
  return { says: t(`landing.sample.status.${key}`), more: t(`landing.sample.statusMore.${key}`, { total: formatCents(order.totalCents, locale), time: READY_AT }) };
}

function Bill({ order, run }: Part) {
  const t = useT(), locale = useLocale(), all = lineCount(order);
  const lines = [...order.items.map((i) => [`${i.quantity} ${t(itemKey(order, i.part))}`, i.cents] as const), [t("landing.sample.fee"), FEE_CENTS] as const, [t("landing.sample.tax"), order.taxCents] as const];
  // The sum runs up as the lines appear and ends on the order's own total.
  const total = run.seen > all ? order.totalCents : Math.round((order.totalCents * run.seen) / (all + 1));
  return (
    <div className={cn(`t${run.beat % 2}`, "flex flex-col gap-1.25 rounded-[16px] border border-hairline px-4 py-3.5 tabular-nums")}>
      <div className="font-semibold">{order.store}</div>
      {lines.map(([what, cents], n) => <div key={what} className={cn("fade flex justify-between gap-3 text-graphite", n < run.seen ? "" : "opacity-0")}><span>{what}</span><span>{formatCents(cents, locale)}</span></div>)}
      <div className="mt-1.25 flex items-baseline justify-between border-t border-coal pt-2.25 font-semibold"><span>{t("landing.sample.total")}</span><span className="text-[22px] leading-[1.2]">{formatCents(total, locale)}</span></div>
    </div>
  );
}

function Track({ order, run }: Part) {
  const { says, more } = useStatus({ order, run });
  return (
    <div className="flex flex-col gap-2.5">
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-[#e4e4e4]"><div className="filling h-full origin-left rounded-full bg-coal" style={{ transform: `scaleX(${FILL[run.step]})` }} /></div>
      <div aria-live="polite"><div key={run.beat} className={`t${run.beat % 2}`}><div className="text-[24px] leading-[1.2] font-semibold tracking-[-0.01em]">{says}</div><div className="pt-0.75 text-graphite">{more}</div></div></div>
      {run.step === 2 ? <div className="grid grid-cols-4 gap-1.5">{[...order.pin].map((d, i) => <span key={i} className="pop grid h-13 place-items-center rounded-[10px] bg-[#ededed] text-[26px] font-semibold tabular-nums" style={{ animationDelay: `${i * 70}ms` }}>{d}</span>)}</div> : null}
    </div>
  );
}

function AskField({ order, run }: Part) {
  const t = useT(), typing = run.stage === "type";
  return (
    <div className="mt-auto flex min-h-13 items-center justify-between gap-2.5 rounded-[26px] bg-[#f2f2f2] py-1.5 pr-1.5 pl-4.5">
      <span className={cn("leading-[1.3]", typing ? "text-coal" : "text-[#6b6b6b]")}>{typing ? [...t(`landing.sample.${order.key}.ask`)].slice(0, run.chars).join("") : t("landing.sample.askAnything")}{typing ? <span className="caret" aria-hidden /> : null}</span>
      <span aria-hidden className={cn("slide grid size-10 flex-none place-items-center rounded-full", typing ? "bg-coal" : "bg-[#8a8a8a]")}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5.5V19" /><path d="M18 11C18 11 13.58 5 12 5C10.42 5 6 11 6 11" /></svg>
      </span>
    </div>
  );
}

function Screen({ order, run }: Part) {
  const t = useT(), beat = `t${run.beat % 2}`;
  const priced = run.stage === "bill" || run.stage === "fly" || run.stage === "live";
  return (
    <div className="glass flex h-[664px] flex-col gap-3.5 overflow-hidden rounded-[43px] bg-white px-4 pt-9.5 pb-4 text-[16px] leading-[1.4] text-coal">
      <div className="text-center font-semibold">{MARKS ? order.assistant : ""}</div>
      {run.stage !== "type" ? <div className={cn(beat, "max-w-[232px] self-end rounded-[20px_20px_4px_20px] bg-[#ededed] px-3.5 py-2.5 box-content")}>{t(`landing.sample.${order.key}.ask`)}</div> : null}
      {run.stage === "think" ? <div aria-hidden className="flex gap-1.25 px-1 py-2"><span className="dot" /><span className="dot [animation-delay:.14s]" /><span className="dot [animation-delay:.28s]" /></div> : null}
      {priced ? <Bill order={order} run={run} /> : null}
      {run.stage === "live" ? <Track order={order} run={run} /> : null}
      <AskField order={order} run={run} />
    </div>
  );
}

export function Handset({ order, run }: Part) {
  return (
    <div className="handset relative z-2 mr-[-262px] mb-[-32px] flex-[0_0_326px] self-end">
      <div aria-hidden className="cast absolute inset-[26px_-22px_-26px_22px] rounded-[60px] bg-black/46 blur-[24px]" />
      <div aria-hidden className="absolute inset-[3px_-4px_-5px_2px] rounded-[60px] bg-black/50 blur-[5px]" />
      <div className={cn(`z${run.beat % 2}`, "relative rounded-[58px] p-1")} style={{ background: FRAME, boxShadow: "inset 0 0 1px 1px rgba(255,255,255,.35), 0 1px 1px rgba(0,0,0,.5)" }}>
        {([["-left-0.75 top-[118px] h-7.5"], ["-left-0.75 top-[172px] h-14"], ["-left-0.75 top-[240px] h-14"], ["-right-0.75 top-[196px] h-22"]] as const).map(([place]) => <span key={place} aria-hidden className={cn("absolute w-1 rounded-[2px]", place)} style={{ background: SIDE_BUTTON }} />)}
        <div className="relative rounded-[54px] bg-[#050505] p-2.75 shadow-[inset_0_0_0_1.5px_#000,inset_0_0_3px_2px_#2b2a29]">
          <span aria-hidden className="absolute top-6 left-1/2 z-2 -ml-[6.5px] size-3.25 rounded-full bg-[radial-gradient(circle_at_38%_34%,#54606e_0_8%,#151a21_30%,#000_62%)]" />
          <Screen order={order} run={run} />
        </div>
      </div>
    </div>
  );
}
