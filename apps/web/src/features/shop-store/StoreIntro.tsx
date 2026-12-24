// Who this is and whether they are taking orders, before anything else on the page.
"use client";
import type { PublicMenuResponse } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { Notice, StatusDot } from "@maple/ui";

const STATES = { OPEN: "open", CLOSED: "closed", CLOSING_SOON: "closing", PAUSED: "paused", NOTHING_AVAILABLE: "nothing" } as const;

export function StoreIntro({ store }: { readonly store: PublicMenuResponse["store"] }) {
  const t = useT();
  const locale = useLocale();
  const state = STATES[store.ordering];
  const opens = store.opens_at ? t("shop.store.opensAt", { time: formatScheduled(store.opens_at, locale, store.timezone) }) : null;
  const facts = [
    ...(store.accepts_pickup ? [t("shop.store.pickup")] : []), ...(store.accepts_delivery ? [t("shop.store.delivery")] : []),
    ...(state === "open" && store.prep_time_minutes > 0 ? [t("shop.store.prep", { minutes: store.prep_time_minutes })] : []),
    ...(store.service_fee_cents > 0 ? [t("shop.store.serviceFee", { fee: formatCents(store.service_fee_cents, locale) })] : []), // S4: before any price
  ];
  return (
    <header className="pt-8 pb-6 sm:pt-12 sm:pb-8">
      <h1 className="text-[36px] leading-[1.1] font-bold tracking-[-0.025em] text-balance break-words text-ink sm:text-[48px]">{store.name}</h1>
      <p className="mt-1 text-base text-ink-muted">{store.city}, {store.province}</p>
      <ul className="m-tnum mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-[15px] text-ink-muted">
        <li className="flex items-center gap-2 font-medium text-ink"><StatusDot tone={state === "open" ? "success" : "neutral"} />{t(`shop.store.${state}`)}</li>
        {facts.map((f) => <li key={f}>{f}</li>)}
      </ul>
      {state !== "open" ? <Notice tone="warning" className="mt-6">{t(`shop.store.${state}Note`)}{state === "closed" && opens ? ` ${opens}` : null}</Notice> : null}
    </header>
  );
}
