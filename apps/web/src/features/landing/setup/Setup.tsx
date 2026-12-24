import { CutleryIcon, Icon, IdIcon, StoreIcon, TapIcon } from "@maple/ui";
import { BENCH, srcSet } from "../photos/index.ts";
import type { T } from "../types.ts";

const STEPS = [["store", StoreIcon], ["menu", CutleryIcon], ["bank", IdIcon], ["practise", TapIcon]] as const;

export function Setup({ t }: { readonly t: T }) {
  return (
    <section id="setup" className="lp-pad py-[clamp(76px,7.1cqi,102px)]">
      <div className="mx-auto grid max-w-[1264px] grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] items-stretch gap-x-[clamp(40px,6cqi,96px)] gap-y-10">
        <img data-m="bench" src={BENCH.main.src} srcSet={srcSet(BENCH)} sizes="(min-width: 960px) 600px, 100vw" width={BENCH.main.width} height={BENCH.main.height} loading="lazy" decoding="async" alt={t("landing.setup.photo")} className="bench block h-full max-h-[560px] min-h-[clamp(280px,40cqi,560px)] w-full rounded-[24px] object-cover" />
        <div className="flex flex-col justify-center gap-[clamp(28px,3.4cqi,44px)]">
          <h2 className="lp-title">{t("landing.setup.title")}</h2>
          <ol data-m="steps" className="border-b border-hairline">
            {STEPS.map(([key, icon]) => (
              <li key={key} className="grid gap-1.5 border-t border-hairline py-4.5">
                <h3 className="flex items-center gap-4.5 text-[clamp(22px,1.9cqi,26px)] leading-[1.2] font-medium tracking-[-0.015em]"><Icon icon={icon} size={28} strokeWidth={1.5} className="flex-none" />{t(`landing.setup.${key}.title`)}</h3>
                <p className="pl-11.5 text-[17px] text-graphite">{t(`landing.setup.${key}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
