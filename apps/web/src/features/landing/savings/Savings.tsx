"use client";
import { formatCents, formatCount, useLocale, useT } from "@maple/i18n";
import { useState } from "react";
import { Lines } from "../Lines.tsx";
import { dollars, estimate } from "./estimate.ts";
import { OrderFlow, type Asker } from "./OrderFlow.tsx";
import { SavingsChart } from "./SavingsChart.tsx";
import "../styles/savings.css";

interface SliderProps { readonly label: string; readonly shown: string; readonly value: number; readonly min: number; readonly max: number; readonly step?: number; readonly onChange: (v: number) => void }

function Slider({ label, shown, value, min, max, step = 1, onChange }: SliderProps) {
  // The white line ends under the middle of the thumb, which is 28px wide.
  const done = `calc(14px + (100% - 28px) * ${((value - min) / (max - min)).toFixed(4)})`;
  return (
    <label className="block">
      <span className="flex justify-between">{label}<span className="font-semibold tabular-nums">{shown}</span></span>
      <span className="relative block pb-1.75"><span aria-hidden className="absolute top-5 left-0 h-1 rounded-[4px] bg-white" style={{ width: done }} />
        <input className="r lp-range" type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown} onChange={(e) => { onChange(Math.trunc(e.target.valueAsNumber)); }} /></span>
    </label>
  );
}

export function Savings() {
  const t = useT(), locale = useLocale();
  const [asker, setAsker] = useState<Asker>("claude"), [orders, setOrders] = useState(300), [average, setAverage] = useState(40), [rate, setRate] = useState(25);
  const sums = estimate({ orders, averageDollars: average, commissionPercent: rate }), order = dollars(average * 100, locale);
  return (
    <section id="keep" className="lp-pad bg-coal pt-[clamp(32px,4cqi,64px)] pb-[clamp(76px,7.1cqi,102px)] text-white">
      <div className="mx-auto flex max-w-[1264px] flex-col gap-[clamp(40px,3.8cqi,56px)]">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
          <h2 className="lp-title"><Lines text={t("landing.keep.title")} /></h2>
          <p data-m="aside" aria-live="polite" className="min-h-19.5 w-[min(400px,100%)] text-[18px] text-bone">{t(`landing.keep.${asker}`)}</p>
        </div>
        <OrderFlow asker={asker} onPick={setAsker} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] items-end gap-x-[clamp(40px,6cqi,96px)] gap-y-14 pt-[clamp(8px,2cqi,32px)]">
          <div className="flex flex-col gap-10">
            <div aria-live="polite">
              <div data-m="sum" className="-ml-[0.03em] text-[clamp(80px,10.4cqi,150px)] leading-[0.9] font-medium tracking-[-0.045em]">{dollars(Math.abs(sums.monthly), locale)}</div>
              <div className="pt-3 text-[clamp(20px,1.8cqi,26px)] leading-[1.3] font-medium">{t(sums.monthly >= 0 ? "landing.keep.more" : "landing.keep.less")}</div>
            </div>
            <div className="flex flex-col gap-2.5 text-[18px]">
              <Slider label={t("landing.keep.orders")} shown={formatCount(orders, locale)} value={orders} min={50} max={2000} step={50} onChange={setOrders} />
              <Slider label={t("landing.keep.average")} shown={order} value={average} min={15} max={120} onChange={setAverage} />
              <Slider label={t("landing.keep.rate")} shown={`${rate}%`} value={rate} min={0} max={35} onChange={setRate} />
            </div>
          </div>
          <SavingsChart sums={sums} orders={orders} rate={rate} />
        </div>
        <p className="max-w-[760px] text-[16px] text-[#b5b2ae]">{t("landing.keep.note", { order, here: formatCents(sums.here, locale), there: formatCents(sums.there, locale), rate })}</p>
      </div>
    </section>
  );
}
