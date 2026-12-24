// The order on the restaurant's board. It moves from lane to lane as its button is pressed.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { cn, Icon, TickIcon } from "@maple/ui";
import type { SampleOrder } from "./sampleOrders.ts";
import { itemKey } from "./sampleOrders.ts";
import type { RunState } from "./useOrderRun.ts";

interface Part { readonly order: SampleOrder; readonly run: RunState }

function Boxes({ order, run }: Part) {
  const all = run.keys === 4;
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {[...order.pin].map((d, n) => <span key={n} className={cn("slide grid h-11 place-items-center rounded-[8px] border-[1.5px] text-[22px] font-semibold", all ? "border-sun bg-sun" : n < run.keys ? "border-coal bg-white" : "border-[#b8b8b8] bg-white")}>{n < run.keys ? d : ""}</span>)}
    </div>
  );
}

function Clock({ order, run }: Part) {
  const t = useT(), left = run.secondsLeft;
  const label = run.step === 0 ? "accept" : run.step === 1 ? "ready" : run.keys === 4 ? "match" : "code";
  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="text-[16px] text-graphite">{t(`landing.sample.clock.${label}`)}</div>
      {run.step < 2 ? <div className="text-[44px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{run.step === 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "7:05"}</div> : <Boxes order={order} run={run} />}
    </div>
  );
}

export function BoardTicket({ order, run, onNext }: Part & { readonly onNext: () => void }) {
  const t = useT(), locale = useLocale();
  const done = run.pressed && (run.step < 2 || run.keys === 4);
  const act = run.step === 0 ? (run.pressed ? "accepted" : "accept") : run.step === 1 ? (run.pressed ? "readied" : "ready") : run.pressed ? (run.keys === 4 ? "handed" : "checking") : "hand";
  return (
    <div className="tk move absolute top-0 left-0 h-[calc(100%-128px)] w-[calc((100%-24px)/3)] p-2" style={{ transform: `translateX(calc(${run.step} * (100% + 12px)))` }}>
      <div className={cn(run.leaving ? "gone" : run.step === 0 ? `d${run.order % 2}` : "", "flex h-full flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.12),0_16px_32px_rgb(0_0_0/0.16)]")}>
        <div className={cn("band px-4.5 py-4.25 font-geist-mono text-[33px] leading-none font-semibold tracking-[-0.04em]", run.step === 1 ? "bg-coal text-white" : "bg-sun text-coal")}>{order.code}</div>
        <div className="flex flex-1 flex-col gap-3 px-4.5 pt-3.5 pb-4.5">
          <div className="text-[16px] leading-[1.4] text-graphite"><b className="font-semibold text-coal">{order.name}</b> · {t("landing.sample.pickup")}<br />{t("landing.sample.paid", { total: formatCents(order.totalCents, locale) })}</div>
          <div className="flex flex-col gap-2.5 border-t border-hairline pt-3 text-[18px] leading-[1.3]">
            {order.items.map((i) => (
              <div key={i.part} className="grid grid-cols-[32px_1fr] font-semibold"><span>{i.quantity}×</span><span>{t(itemKey(order, i.part))}<span className="block text-[15px] font-normal text-graphite">{t(i.part === "second" ? "landing.sample.sushi.secondNote" : `landing.sample.${order.key}.firstNote`)}</span></span></div>
            ))}
          </div>
          <Clock order={order} run={run} />
          <button type="button" onClick={onNext} className={cn("tap flex min-h-15 items-center justify-center gap-2 rounded-[12px] text-[18px] font-medium", done ? "bg-sun text-coal" : "bg-coal text-white")}>
            {done ? <Icon icon={TickIcon} size={22} strokeWidth={2.5} className="tick flex-none" /> : null}{t(`landing.sample.act.${act}`)}
          </button>
        </div>
      </div>
    </div>
  );
}
