import { PLATING, srcSet } from "../photos/index.ts";
import type { T } from "../types.ts";

const FACTS = [["0%", "commission"], ["$1", "fee"], ["2.9%", "card"]] as const;

export function Paid({ t }: { readonly t: T }) {
  return (
    <section id="paid" className="relative overflow-hidden bg-coal text-white">
      <img data-m="plating" src={PLATING.main.src} srcSet={srcSet(PLATING)} sizes="100vw" width={PLATING.main.width} height={PLATING.main.height} loading="lazy" decoding="async" alt={t("landing.paid.photo")} className="plates absolute top-0 right-0 size-full object-cover object-[70%_60%]" />
      <div aria-hidden className="shade absolute inset-0 bg-[linear-gradient(90deg,rgb(12_11_10/0.94)_0,rgb(12_11_10/0.84)_36%,rgb(12_11_10/0)_66%)]" />
      <div className="lp-pad relative mx-auto flex min-h-[clamp(600px,41cqi,620px)] max-w-[1360px] items-center py-[clamp(76px,7.1cqi,102px)]">
        <div className="paidtext flex flex-[0_1_560px] flex-col gap-12">
          <div className="flex flex-col gap-4"><h2 className="lp-title text-balance">{t("landing.paid.title")}</h2><p className="max-w-[440px] text-[18px] text-[#dcdcdc]">{t("landing.paid.lead")}</p></div>
          <dl data-m="sums" className="flex flex-col gap-6">
            {FACTS.map(([figure, key]) => <div key={key} className="grid grid-cols-[clamp(88px,12cqi,168px)_1fr] items-baseline gap-6"><dt className="text-[clamp(32px,3.1cqi,44px)] leading-none font-medium tracking-[-0.045em]">{figure}</dt><dd className="text-[18px]">{t(`landing.paid.${key}`)}</dd></div>)}
          </dl>
        </div>
      </div>
    </section>
  );
}
