import { ORDER_FOOD, SIGN_UP } from "../destinations.ts";
import { within } from "../../search-engines/index.ts";
import type { T } from "../types.ts";

const LINKS = [[ORDER_FOOD, "order"], ["/help", "help"], ["/legal/terms", "terms"], ["/legal/privacy", "privacy"]] as const;

export function Closing({ t, base }: { readonly t: T; readonly base: string }) {
  return (
    <section id="add" className="bg-sun text-coal">
      <div className="lp-wrap lp-pad flex flex-col gap-[clamp(60px,5.8cqi,84px)] pt-[clamp(72px,6.2cqi,90px)] pb-8">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-9">
          <h2 className="lp-closing max-w-[940px] min-w-0 flex-[1_1_520px] text-balance">{t("landing.close.title")}</h2>
          <a href={SIGN_UP} className="flex min-h-16 items-center rounded-[12px] bg-coal px-8 text-[19px] font-medium text-white hover:bg-seam">{t("landing.add")}</a>
        </div>
        <footer className="flex flex-wrap items-center gap-x-7 border-t border-coal pt-3 text-[16px]">
          <span className="mr-auto py-3 pr-6 font-medium">{t("landing.close.place")}</span>
          {LINKS.map(([href, key]) => <a key={key} href={within(base, href)} className="flex min-h-11 items-center underline-offset-4 hover:underline">{t(`landing.close.${key}`)}</a>)}
        </footer>
      </div>
    </section>
  );
}
