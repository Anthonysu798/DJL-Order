// The offer to both sides, and the three ways food leaves the kitchen. Picking a side changes who the three texts speak to.
"use client";
import { useT } from "@maple/i18n";
import { cn, DeliveryIcon, Icon, PickupIcon, ScooterIcon, StoreIcon } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { ORDER_FOOD, SIGN_UP } from "../destinations.ts";
import { Said, useOpening } from "../opening/index.ts";
import { Digits, Trip } from "./WayScene.tsx";
import "../styles/handover.css";

type Side = "guest" | "owner";
type Way = "pickup" | "drivers" | "courier";
const WAYS = [["pickup", PickupIcon], ["drivers", ScooterIcon], ["courier", DeliveryIcon]] as const;

function Offer({ side, on, onPick, children }: { readonly side: Side; readonly on: boolean; readonly onPick: () => void; readonly children: ReactNode }) {
  const t = useT(), { dir, tight, link } = useOpening();
  return (
    <div data-m="side" className="flex flex-col items-start gap-5">
      <button type="button" onClick={onPick} aria-pressed={on} dir={dir} className={cn("pickside w-full text-start", on ? "text-coal" : "text-[#767676]")}>
        <span className="flex items-center gap-2.5 text-[18px] font-medium"><Icon icon={side === "guest" ? PickupIcon : StoreIcon} size={24} strokeWidth={1.5} className="flex-none" />{t(side === "guest" ? "landing.handover.forGuests" : "landing.handover.forOwners")}</span>
        <span className={cn("block pt-3.5 text-[clamp(32px,3.6cqi,52px)] font-medium text-balance", tight ? "leading-[1.06] tracking-[-0.045em]" : "leading-[1.28] tracking-normal")}><Said line={side} /></span>
      </button>
      <a href={side === "guest" ? link(ORDER_FOOD) : SIGN_UP} className={cn("flex min-h-13 items-center rounded-[10px] px-5.5 text-[17px] font-medium", on ? "bg-sun hover:bg-sunlit" : "bg-fog hover:bg-[#e2e2e2]")}>{children}</a>
    </div>
  );
}

function WayCard({ way, icon, side, on, onPick }: { readonly way: Way; readonly icon: (typeof WAYS)[number][1]; readonly side: Side; readonly on: boolean; readonly onPick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onPick} onMouseEnter={onPick} aria-pressed={on} className={cn("way relative h-[400px] min-w-0 overflow-hidden rounded-[24px] text-left", on ? "on bg-coal text-white" : "bg-[#f1f1f1] text-coal")} style={{ flex: `${on ? 2.7 : 1} 1 0` }}>
      <span aria-hidden className={cn("scene absolute inset-x-0 top-0 h-[250px] [mask-image:linear-gradient(180deg,#000_90%,transparent)]", on ? "" : "opacity-0")}>{way === "pickup" ? <Digits /> : <Trip by={way} />}</span>
      <span aria-hidden className={cn("ghost absolute top-6 left-[clamp(18px,1.8cqi,26px)]", on && "-translate-y-4 opacity-0")}><Icon icon={icon} size={112} strokeWidth={0.75} /></span>
      <span className="absolute inset-x-[clamp(20px,2cqi,28px)] bottom-6 flex flex-col gap-2">
        <span className="flex items-center gap-3 text-[clamp(22px,2cqi,28px)] leading-[1.2] font-medium tracking-[-0.025em]"><span className="mini flex"><Icon icon={icon} size={28} strokeWidth={1.5} className="flex-none" /></span><span>{t(`landing.handover.${way}.${side}Title`)}</span></span>
        <span className={cn("fold grid", on ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]")}><span className="block min-h-0 overflow-hidden"><span className="say block w-[min(460px,70cqi)] text-[18px] leading-[1.45] text-[#dcdcdc]">{t(`landing.handover.${way}.${side}`)}</span></span></span>
      </span>
    </button>
  );
}

export function Handover() {
  const t = useT(), [side, setSide] = useState<Side>("guest"), [way, setWay] = useState<Way>("drivers");
  return (
    <section id="handover" className="lp-pad pb-[clamp(72px,5.6cqi,80px)]">
      <div className="mx-auto flex max-w-[1264px] flex-col gap-[clamp(36px,3.4cqi,48px)] pt-[clamp(64px,6cqi,88px)]">
        <h2 className="sr-only">{t("landing.nav.item.handover")}</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] gap-x-[clamp(32px,5cqi,80px)] gap-y-10">
          <Offer side="guest" on={side === "guest"} onPick={() => { setSide("guest"); }}>{t("landing.handover.find")}</Offer>
          <Offer side="owner" on={side === "owner"} onPick={() => { setSide("owner"); }}><Said line="add" /></Offer>
        </div>
        <div data-m="ways" className="ways flex gap-3">{WAYS.map(([key, icon]) => <WayCard key={key} way={key} icon={icon} side={side} on={key === way} onPick={() => { setWay(key); }} />)}</div>
      </div>
    </section>
  );
}
