// What the tablet shows in each moment. Samples: nothing here reaches a real board.
"use client";
import { useLocale, useT } from "@maple/i18n";
import { AlertIcon, cn, Icon, RingingIcon } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { dollars } from "../savings/estimate.ts";

export type Moment = "ring" | "busy" | "out" | "stop" | "paper" | "today";
const DISHES = ["salmon", "tuna", "dragon", "avocado"] as const;
const HOURS = ["h-[22%]", "h-[55%]", "h-[99%]", "h-[88%]", "h-[44%]", "h-[22%]", "h-[33%]", "h-[77%]", "h-[66%]"] as const;
const SALES_TODAY = 128_400, ORDERS_TODAY = 46;

const Frame = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => <div className="t0 flex flex-col gap-4"><div className="text-[26px] leading-[1.2] font-medium tracking-[-0.025em]">{title}</div>{children}</div>;

function NewOrder() {
  const t = useT(), key = "grid h-12 place-items-center rounded-[10px] bg-fog";
  return (
    <Frame title={t("landing.tablet.ring.title")}>
      <div className="overflow-hidden rounded-[14px] bg-white shadow-[0_0_0_1px_#dcdcdc,0_16px_32px_rgb(0_0_0/0.1)]">
        <div className="flex items-center justify-between bg-sun px-5 py-4.5 font-geist-mono text-[32px] leading-none font-semibold tracking-[-0.04em]">EWK-855<span className="bell flex"><Icon icon={RingingIcon} size={30} strokeWidth={1.5} /></span></div>
        <div className="flex flex-col gap-3.5 px-5 pt-4.5 pb-5 text-[18px]">
          <span><b className="font-semibold">{t("landing.tablet.ring.what")}</b><br /><span className="text-graphite">{t("landing.tablet.ring.who")}</span></span>
          <span className="flex items-center gap-2.5 rounded-[10px] bg-mist px-3.5 py-3 text-[16px]"><Icon icon={AlertIcon} size={22} strokeWidth={1.5} className="flex-none" />{t("landing.tablet.ring.allergy")}</span>
          <span className="grid h-14 place-items-center rounded-[10px] bg-coal font-medium text-white">{t("landing.tablet.ring.accept")}</span>
          <span className="grid grid-cols-2 gap-2 text-[16px] font-medium"><span className={cn(key, "text-center text-[15px] leading-[1.15]")}>{t("landing.tablet.ring.changes")}</span><span className={key}>{t("landing.tablet.ring.reject")}</span></span>
        </div>
      </div>
    </Frame>
  );
}

function Choices({ title, labels, start }: { readonly title: string; readonly labels: readonly string[]; readonly start: number }) {
  const [on, setOn] = useState(start);
  return (
    <Frame title={title}>
      {labels.map((label, n) => (
        <button key={label} type="button" onClick={() => { setOn(n); }} aria-pressed={n === on} className={cn("flex min-h-16 items-center justify-between rounded-[12px] px-5 text-left text-[18px] font-medium", n === on ? "bg-coal text-white" : "bg-mist text-coal hover:bg-[#e2e2e2]")}>
          {label}<span aria-hidden className={cn("slide size-3 rounded-full bg-sun", n === on ? "scale-100" : "scale-0")} />
        </button>
      ))}
    </Frame>
  );
}

function SoldOut() {
  const t = useT(), [out, setOut] = useState<readonly string[]>(["tuna"]);
  return (
    <Frame title={t("landing.tablet.out.title")}>
      <div>
        {DISHES.map((key) => {
          const gone = out.includes(key), dish = t(`landing.tablet.out.${key}`);
          return (
            <div key={key} className="flex min-h-20 items-center justify-between gap-4 border-t border-[#e2e2e2]">
              <span className="leading-[1.35]"><span className={cn("text-[19px] font-medium", gone && "text-[#6b6b6b]")}>{dish}</span><span className="block text-[16px] text-graphite">{t(gone ? "landing.tablet.out.gone" : "landing.tablet.out.here")}</span></span>
              <button type="button" onClick={() => { setOut(gone ? out.filter((x) => x !== key) : [...out, key]); }} aria-label={t(gone ? "landing.tablet.out.backAria" : "landing.tablet.out.markAria", { dish })} className={cn("min-h-12 rounded-[10px] px-4 text-[16px] font-medium whitespace-nowrap hover:bg-[#e2e2e2]", gone ? "bg-sun" : "bg-fog")}>{t(gone ? "landing.tablet.out.back" : "landing.tablet.out.mark")}</button>
            </div>
          );
        })}
      </div>
    </Frame>
  );
}

function Ticket() {
  const t = useT();
  const line = (what: "first" | "second") => <span key={what}>{t(`landing.tablet.paper.${what}`)}<br /><span className="pl-[3ch] text-graphite">{t(`landing.tablet.paper.${what}Note`)}</span></span>;
  return (
    <Frame title={t("landing.tablet.paper.title")}>
      <div className="w-[min(290px,100%)] self-center rounded-[5px] border-t-10 border-seam">
        <div className="paper mx-2.5 flex flex-col gap-3.5 bg-white px-5.5 pt-6.5 pb-8 font-geist-mono text-[16px] leading-[1.5] shadow-[0_0_0_1px_#e2e2e2,0_20px_32px_rgb(0_0_0/0.12)]">
          <span className="text-[34px] leading-none font-semibold tracking-[-0.05em]">K7P-2QX</span>
          <span className="border-b border-dashed border-coal pb-3">{t("landing.tablet.paper.kind")}<br />Nadia M<br />{t("landing.tablet.paper.ready")}</span>
          {line("first")}{line("second")}
        </div>
      </div>
    </Frame>
  );
}

function Today() {
  const t = useT(), locale = useLocale(), big = "text-[44px] leading-[1.1] font-medium tracking-[-0.045em]";
  const from = [["ChatGPT", 21, "w-[46%]"], ["Claude", 16, "w-[35%]"], [t("landing.tablet.today.website"), 9, "w-[20%]"]] as const;
  return (
    <Frame title={t("landing.tablet.today.title")}>
      <div className="flex flex-wrap gap-x-10 gap-y-2"><span><span className="block text-[16px] text-graphite">{t("landing.tablet.today.sales")}</span><span className={big}>{dollars(SALES_TODAY, locale)}</span></span><span><span className="block text-[16px] text-graphite">{t("landing.tablet.today.orders")}</span><span className={big}>{ORDERS_TODAY}</span></span></div>
      <div>
        <div aria-hidden className="box-content flex h-33 items-end gap-1.5 border-b border-coal">{HOURS.map((h, i) => <span key={i} className={cn("flex-1 rounded-t-[5px]", h, i === 2 ? "bg-sun" : "bg-[#d6d6d6]")} />)}</div>
        <div className="flex justify-between pt-1.5 text-[15px] text-graphite"><span>{t("landing.tablet.today.noon")}</span><span>{t("landing.tablet.today.busiest")}</span><span>{t("landing.tablet.today.eight")}</span></div>
      </div>
      <div className="flex flex-col gap-2.5">{from.map(([name, n, w]) => <div key={name} className="grid grid-cols-[84px_1fr_28px] items-center gap-3.5 text-[16px]"><span>{name}</span><span className="h-2 rounded-full bg-fog"><span className={cn("block h-full rounded-full bg-coal", w)} /></span><span className="text-right font-medium tabular-nums">{n}</span></div>)}</div>
    </Frame>
  );
}

export function MomentScreen({ moment }: { readonly moment: Moment }) {
  const t = useT();
  switch (moment) {
    case "ring": return <NewOrder />;
    case "busy": return <Choices title={t("landing.tablet.busy.title")} start={1} labels={[t("landing.tablet.busy.ten"), t("landing.tablet.busy.twenty"), t("landing.tablet.busy.thirty")]} />;
    case "out": return <SoldOut />;
    case "stop": return <Choices title={t("landing.tablet.stop.title")} start={0} labels={[t("landing.tablet.stop.half"), t("landing.tablet.stop.hour"), t("landing.tablet.stop.today"), t("landing.tablet.stop.resume")]} />;
    case "paper": return <Ticket />;
    case "today": return <Today />;
  }
}
