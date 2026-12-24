// Six moments of a service, each with what the tablet shows, and eight smaller things it does.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, AnalyticsIcon, CalendarIcon, CardReaderIcon, cn, FireIcon, Icon, LanguagesIcon, PauseIcon, PrinterIcon, RefundIcon, RingingIcon, StoreIcon, TeamIcon, UnavailableIcon, UploadIcon } from "@maple/ui";
import { useState } from "react";
import { MomentScreen, type Moment } from "./MomentScreen.tsx";

const MOMENTS = [["ring", RingingIcon], ["busy", FireIcon], ["out", UnavailableIcon], ["stop", PauseIcon], ["paper", PrinterIcon], ["today", AnalyticsIcon]] as const;
const EXTRAS = [["holidays", CalendarIcon], ["logins", TeamIcon], ["allergy", AlertIcon], ["refunds", RefundIcon], ["stores", StoreIcon], ["languages", LanguagesIcon], ["upload", UploadIcon], ["finance", CardReaderIcon]] as const;

export function TabletMoments() {
  const t = useT(), [moment, setMoment] = useState<Moment>("ring");
  return (
    <section id="tablet" className="lp-pad pt-[clamp(76px,7.1cqi,102px)] pb-[clamp(56px,5cqi,72px)]">
      <div className="mx-auto flex max-w-[1264px] flex-col gap-[clamp(48px,5.2cqi,76px)]">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] items-center gap-x-[clamp(40px,6cqi,96px)] gap-y-12">
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-4"><h2 className="lp-title text-balance">{t("landing.tablet.title")}</h2><p className="max-w-[460px] text-[18px] text-graphite">{t("landing.tablet.lead")}</p></div>
            <div data-m="moments" className="-mx-4.5 flex flex-col gap-1">
              {MOMENTS.map(([key, icon]) => {
                const on = key === moment;
                return (
                  <button key={key} type="button" onClick={() => { setMoment(key); }} aria-pressed={on} className={cn("mo flex gap-4 rounded-[14px] px-4.5 py-4 text-left", on ? "bg-mist text-coal" : "text-graphite")}>
                    <Icon icon={icon} size={26} strokeWidth={1.5} className="mt-px flex-none" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[clamp(19px,1.55cqi,22px)] leading-[1.3] font-medium tracking-[-0.015em]">{t(`landing.tablet.moment.${key}.title`)}</span>
                      <span className={cn("fold grid", on ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}><span className="block min-h-0 overflow-hidden"><span className="block max-w-[380px] pt-1.5 text-[17px] leading-[1.45] text-graphite">{t(`landing.tablet.moment.${key}.body`)}</span></span></span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div data-m="stage" className="stage relative h-[620px] overflow-hidden rounded-[24px] bg-sun">
            <div data-m="unit" className="unit absolute top-16 -right-14 -bottom-22 left-[11%] rounded-[36px] bg-black p-3.5 shadow-[0_32px_64px_rgb(0_0_0/0.24)]">
              <div className="h-full overflow-hidden rounded-[24px] bg-white py-8 pr-[clamp(76px,7cqi,100px)] pl-[clamp(20px,2.4cqi,36px)]"><MomentScreen key={moment} moment={moment} /></div>
            </div>
          </div>
        </div>
        <div data-m="extras" className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-x-[clamp(24px,3cqi,48px)] gap-y-10 border-t border-hairline pt-[clamp(40px,4.4cqi,64px)]">
          {EXTRAS.map(([key, icon]) => (
            <div key={key} className="flex flex-col gap-3.5"><Icon icon={icon} size={30} strokeWidth={1.5} className="flex-none" />
              <div><h3 className="text-[19px] leading-[1.3] font-medium tracking-[-0.01em]">{t(`landing.tablet.extra.${key}.title`)}</h3><p className="mt-1 max-w-[280px] text-graphite">{t(`landing.tablet.extra.${key}.body`)}</p></div></div>
          ))}
        </div>
      </div>
    </section>
  );
}
