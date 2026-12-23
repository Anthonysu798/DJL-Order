// Who this is and whether they are taking orders, before anything else on the page.
"use client";
import type { PublicMenuResponse } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, StatusDot } from "@maple/ui";

const STATES = { OPEN: "open", CLOSED: "closed", CLOSING_SOON: "closing", PAUSED: "paused", NOTHING_AVAILABLE: "nothing" } as const;

export function StoreIntro({ store }: { readonly store: PublicMenuResponse["store"] }) {
  const t = useT();
  const locale = useLocale();
  const state = STATES[store.ordering];
  const opens = store.opens_at ? t("shop.store.opensAt", { time: formatScheduled(store.opens_at, locale, store.timezone) }) : null;
  return (
    <header className="m-card m-ember flex flex-col gap-10 overflow-hidden p-6 sm:gap-20 sm:p-10">
      <div>
        <h1 className="font-display text-[44px] leading-[1] font-medium tracking-[-0.025em] text-balance break-words text-ink sm:text-[80px]">{store.name}</h1>
        <p className="mt-2 text-lg text-ink-subtle">{store.city}, {store.province}</p>
      </div>
      <ul className="m-tnum flex flex-wrap items-center gap-2 text-[15px] text-ink [&>li]:inline-flex [&>li]:min-h-10 [&>li]:items-center [&>li]:rounded-full [&>li]:bg-sunken [&>li]:px-4">
        <li className="gap-2 font-medium"><StatusDot tone={state === "open" ? "success" : "neutral"} />{t(`shop.store.${state}`)}</li>
        {store.accepts_pickup ? <li>{t("shop.store.pickup")}</li> : null}
        {store.accepts_delivery ? <li>{t("shop.store.delivery")}</li> : null}
        {state === "open" && store.prep_time_minutes > 0 ? <li>{t("shop.store.prep", { minutes: store.prep_time_minutes })}</li> : null}
      </ul>
      {state !== "open" ? <Banner tone="warning">{t(`shop.store.${state}Note`)}{state === "closed" && opens ? ` ${opens}` : null}</Banner> : null}
    </header>
  );
}
