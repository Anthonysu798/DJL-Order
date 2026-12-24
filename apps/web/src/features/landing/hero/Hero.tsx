// The opening: the promise over a market kitchen, and the assistants passing below.
"use client";
import { useT } from "@maple/i18n";
import { cn } from "@maple/ui";
import { SIGN_UP } from "../destinations.ts";
import { Said, useOpening } from "../opening/index.ts";
import { AssistantStrip } from "./AssistantStrip.tsx";
import { KITCHEN, srcSet } from "../photos/index.ts";

const GLASS = "bg-white/14 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] backdrop-blur-[14px] hover:bg-white/24";

export function Hero() {
  const t = useT(), { tight, dir } = useOpening();
  return (
    <section id="top" className="relative overflow-hidden bg-coal text-white">
      <img data-m="photo" src={KITCHEN.main.src} srcSet={srcSet(KITCHEN)} sizes="100vw" width={KITCHEN.main.width} height={KITCHEN.main.height} fetchPriority="high" decoding="async"
        alt={t("landing.hero.photo")} className="absolute inset-0 size-full object-cover object-[50%_42%]" />
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgb(12_11_10/0.62)_0,rgb(12_11_10/0.5)_40%,rgb(12_11_10/0.72)_68%,#0c0b0a_96%)]" />
      <div data-m="words" className="relative mx-auto flex max-w-[1240px] flex-col items-center px-[clamp(20px,3.4cqi,48px)] pt-[clamp(136px,12.5cqi,184px)] text-center">
        <a href="#agents" className={cn("fs flex items-center gap-3 rounded-[12px] py-1.5 pr-4 pl-1.5 text-[16px] font-medium", GLASS)}>
          <span className="rounded-[7px] bg-sun px-2.5 py-1 text-coal">{t("landing.hero.fresh")}</span>{t("landing.hero.freshText")}
        </a>
        <h1 dir={dir} className={cn("fs mt-7 text-[clamp(44px,6.9cqi,104px)] font-medium text-balance [animation-delay:.1s]", tight ? "leading-none tracking-[-0.045em]" : "leading-[1.22] tracking-normal")}><Said line="title" /></h1>
        <p dir={dir} className="fs mt-6 max-w-[620px] text-[clamp(18px,1.5cqi,21px)] leading-[1.45] text-[#e4e4e4] [animation-delay:.2s]"><Said line="lead" /></p>
        <div dir={dir} className="fs mt-9 flex flex-wrap justify-center gap-3 text-[17px] font-medium [animation-delay:.3s]">
          <a href={SIGN_UP} className="flex min-h-14 items-center rounded-[10px] bg-sun px-6.5 text-coal hover:bg-sunlit"><Said line="add" /></a>
          <a href="#try" className={cn("flex min-h-14 items-center rounded-[10px] px-6.5 text-white", GLASS)}><Said line="try" /></a>
        </div>
      </div>
      <div data-m="strip" className="fs relative pt-[clamp(56px,6.6cqi,96px)] pb-[172px] [animation-delay:.45s]">
        <p className="px-5 text-center text-[clamp(18px,1.5cqi,21px)] font-medium tracking-[-0.015em] text-ash">{t("landing.hero.built")} <span className="text-white">{t("landing.hero.builtEnd")}</span></p>
        <AssistantStrip />
      </div>
    </section>
  );
}
