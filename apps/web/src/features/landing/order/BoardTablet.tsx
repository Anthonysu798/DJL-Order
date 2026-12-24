// The restaurant's tablet with its three lanes, as the real board has them.
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { BoardTicket } from "./BoardTicket.tsx";
import { useStatus } from "./Handset.tsx";
import { FRAME, TOP_BUTTON } from "./metal.ts";
import type { SampleOrder } from "./sampleOrders.ts";
import type { RunState } from "./useOrderRun.ts";

interface Part { readonly order: SampleOrder; readonly run: RunState }
export interface Sound { readonly on: boolean; readonly toggle: () => void }
const LANES = ["new", "kitchen", "ready"] as const;

function TopRow({ order, run, sound }: Part & { readonly sound: Sound }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <b className="text-[20px] font-semibold">{order.store}</b>
      <span className="flex items-center gap-2 text-[16px]"><span aria-hidden className="size-2 rounded-full bg-coal" />{t("landing.sample.taking")}</span>
      <span className="ml-auto text-[16px] tabular-nums">{t("landing.sample.done")} <b className={cn(`n${run.served % 2}`, "inline-block font-semibold")}>{run.served}</b></span>
      <button type="button" onClick={sound.toggle} aria-pressed={sound.on} className="flex min-h-11 items-center gap-2 rounded-[8px] bg-fog px-3.5 text-[16px] font-medium">
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M16 14.81V9.19C16 6.04 16 4.47 15.07 4.08C14.15 3.69 13.06 4.8 10.88 7.02C9.75 8.17 9.11 8.43 7.5 8.43C6.1 8.43 5.4 8.43 4.9 8.77C3.85 9.49 4 10.88 4 12C4 13.12 3.85 14.51 4.9 15.23C5.4 15.57 6.1 15.57 7.5 15.57C9.11 15.57 9.75 15.83 10.88 16.98C13.06 19.2 14.15 20.31 15.07 19.92C16 19.53 16 17.96 16 14.81Z" /><path opacity={sound.on ? 1 : 0} d="M19 9C19.63 9.82 20 10.86 20 12C20 13.14 19.63 14.18 19 15" /></svg>
        {t(sound.on ? "landing.sample.soundOn" : "landing.sample.soundOff")}
      </button>
    </div>
  );
}

function SideOrder({ order, run, lane }: Part & { readonly lane: 1 | 2 }) {
  const t = useT(), it = lane === 1 ? order.side : order.sideReady;
  const pushed = run.stage === "live" && run.step === lane;
  return (
    <div className="side relative rounded-[18px] bg-fog">
      <div className="move absolute inset-x-0 top-0 h-[calc(100%-128px)] px-2 pt-2" style={{ transform: `translateY(${pushed ? "100%" : "0%"})` }}>
        <div className="overflow-hidden rounded-[12px] bg-white text-[16px] leading-[1.4]">
          <div className={cn("px-4 py-2 font-geist-mono text-[17px] font-semibold", lane === 1 ? "bg-coal text-white" : "bg-sun text-coal")}>{it.code}</div>
          <div className="px-4 pt-3 pb-3.5"><b className="font-semibold">{it.quantity}× {t(`landing.sample.${order.key}.${lane === 1 ? "side" : "sideReady"}`)}</b><br /><span className="text-graphite">{lane === 1 ? t("landing.sample.readyBy", { time: "6:52" }) : t("landing.sample.waiting")}</span></div>
        </div>
      </div>
    </div>
  );
}

function Lanes({ order, run, onNext, onAgain }: Part & { readonly onNext: () => void; readonly onAgain: () => void }) {
  const t = useT(), live = run.stage === "live";
  return (
    <div className="lanes relative grid min-h-[584px] flex-1 grid-cols-3 gap-3">
      <div className="rounded-[18px] bg-fog" />
      <SideOrder order={order} run={run} lane={1} /><SideOrder order={order} run={run} lane={2} />
      {live && run.step === 3 ? (
        <div className={cn(`t${run.beat % 2}`, "tk absolute inset-y-0 left-0 flex w-[calc((100%-24px)/3)] flex-col justify-center gap-4 p-5 text-center")}>
          <p className="text-[18px] leading-[1.4]">{t("landing.sample.over", { code: order.code })}</p>
          <button type="button" onClick={onAgain} className="tap min-h-13 rounded-[12px] bg-coal font-medium text-white hover:bg-seam">{t("landing.sample.again")}</button>
        </div>
      ) : null}
      {live && run.step < 3 ? <BoardTicket order={order} run={run} onNext={onNext} /> : null}
    </div>
  );
}

export function BoardTablet({ order, run, sound, onNext, onAgain }: Part & { readonly sound: Sound; readonly onNext: () => void; readonly onAgain: () => void }) {
  const t = useT(), { says } = useStatus({ order, run });
  return (
    <div className="slab relative min-w-0 flex-[1_1_0] rounded-[44px] p-1" style={{ background: FRAME, boxShadow: "inset 0 0 1px 1px rgba(255,255,255,.35), 0 40px 80px rgba(0,0,0,.6)" }}>
      <span aria-hidden className="absolute -top-0.75 right-21 h-1 w-16 rounded-[2px] @max-[860px]/page:hidden" style={{ background: TOP_BUTTON }} />
      <div className="bezel relative rounded-[40px] bg-[#050505] p-5 shadow-[inset_0_0_0_1.5px_#000,inset_0_0_3px_2px_#2b2a29]">
        <span aria-hidden className="absolute top-1.5 left-1/2 -ml-1 size-2 rounded-full bg-[radial-gradient(circle_at_38%_34%,#54606e_0_10%,#151a21_34%,#000_66%)]" />
        <div className="screen relative flex min-h-[688px] flex-col gap-4.5 rounded-[20px] bg-white p-[20px_20px_20px_272px] text-coal">
          <TopRow order={order} run={run} sound={sound} />
          <div className="echo hidden rounded-[10px] bg-coal px-3.5 py-2.5 font-medium text-white">{t("landing.sample.theirPhone", { status: says })}</div>
          <div className="heads grid grid-cols-3 gap-3 font-semibold">
            {LANES.map((lane, n) => {
              const here = run.stage === "live" && n === run.step, count = (here ? 1 : 0) + (n ? 1 : 0);
              return <div key={lane} className={cn("flex items-center gap-2 whitespace-nowrap", here ? "text-coal" : "text-graphite")}>{t(`landing.sample.lane.${lane}`)}<span className="slide grid h-6 min-w-6 place-items-center rounded-[12px] bg-coal px-1.75 text-[14px] text-white" style={{ transform: `scale(${count ? 1 : 0})` }}>{count}</span></div>;
            })}
          </div>
          <Lanes order={order} run={run} onNext={onNext} onAgain={onAgain} />
        </div>
      </div>
    </div>
  );
}
