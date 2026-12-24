// Both sides of one sale, and it really runs: pick an order, then press the tablet's button.
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { useRef, type PointerEvent } from "react";
import { Lines } from "../Lines.tsx";
import { BoardTablet } from "./BoardTablet.tsx";
import { Handset } from "./Handset.tsx";
import { SAMPLE_ORDERS } from "./sampleOrders.ts";
import { useOrderRun } from "./useOrderRun.ts";
import { useTones } from "./useTones.ts";
import "../styles/order.css";

export function TryOrder() {
  const t = useT(), { on, toggle, tone } = useTones(), { state: run, run: start, advance } = useOrderRun(tone);
  const rig = useRef<HTMLDivElement>(null), order = SAMPLE_ORDERS[run.order];
  // The phone, its shadow and the tablet follow the pointer by different amounts, so the phone sits above the glass.
  const lean = (e: PointerEvent | null) => {
    if (!rig.current || e?.pointerType === "touch" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = rig.current.getBoundingClientRect(), at = (v: number, from: number, size: number) => (((v - from) / size) * 2 - 1).toFixed(3);
    rig.current.style.setProperty("--x", e ? at(e.clientX, box.left, box.width) : "0");
    rig.current.style.setProperty("--y", e ? at(e.clientY, box.top, box.height) : "0");
  };
  if (!order) return null;
  return (
    <section id="try" className="demo relative -mt-28 bg-[linear-gradient(180deg,rgb(12_11_10/0)_0,#0c0b0a_112px)] px-[clamp(16px,3.4cqi,48px)] pt-14 pb-[clamp(56px,5.4cqi,80px)] text-white">
      <div className="mx-auto flex max-w-[1264px] flex-col gap-[clamp(32px,3.6cqi,52px)]">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <h2 className="lp-title"><Lines text={t("landing.sample.title")} /></h2>
          <div role="group" aria-label={t("landing.sample.choose")} className="relative grid w-[min(360px,100%)] grid-cols-3 rounded-[12px] bg-char p-1 font-medium">
            <span aria-hidden className="slide absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-[8px] bg-white" style={{ transform: `translateX(${run.order * 100}%)` }} />
            {SAMPLE_ORDERS.map((o, n) => <button key={o.key} type="button" onClick={() => { start(n); }} aria-pressed={n === run.order} className={cn("relative min-h-11", n === run.order ? "text-coal" : "text-white")}>{t(`landing.sample.${o.key}.label`)}</button>)}
          </div>
        </div>
        <div data-m="rig">
          <div ref={rig} className="rig relative flex items-center pt-6 pb-10" onPointerMove={lean} onPointerLeave={() => { lean(null); }}>
            <Handset order={order} run={run} />
            {run.stage === "fly" ? <div aria-hidden className="fly absolute top-[380px] left-[178px] z-3 rounded-[10px] bg-sun px-4.5 py-3 text-[24px] leading-none font-semibold text-coal">{order.code}</div> : null}
            <BoardTablet order={order} run={run} sound={{ on, toggle }} onNext={advance} onAgain={() => { start((run.order + 1) % SAMPLE_ORDERS.length); }} />
          </div>
          <p className="relative z-1 -mt-2 text-right text-[16px] text-ash @max-[1140px]/page:mt-5 @max-[720px]/page:text-left">{t("landing.sample.madeUp")}</p>
        </div>
      </div>
    </section>
  );
}
