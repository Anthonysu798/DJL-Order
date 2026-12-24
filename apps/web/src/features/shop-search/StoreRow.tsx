// One restaurant in the results: is it open, how far, how it can reach you, and what it has of what you asked for.
"use client";
import type { SearchResult } from "@maple/contracts";
import { formatCents, formatClock, formatList, useLocale, useT } from "@maple/i18n";
import { StatusDot } from "@maple/ui";
import Link from "next/link";
import { cuisineName } from "./filters.ts";

/** "21:30" on the restaurant's own clock, written the reader's way. */
const wallClock = (hhmm: string, locale: ReturnType<typeof useLocale>) => (/^\d{2}:\d{2}$/.test(hhmm) ? formatClock(`1970-01-01T${hhmm}:00Z`, locale, "UTC") : hhmm);

function Ways({ store }: { readonly store: SearchResult }) {
  const t = useT();
  const locale = useLocale();
  const { pickup, delivery } = store;
  const fee = delivery.fee_estimate_cents_range;
  return (
    <ul className="m-tnum flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-ink sm:col-start-1">
      {pickup.available ? (
        <li>{pickup.ready_in_min ? t("shop.search.pickupReady", { minutes: pickup.ready_in_min }) : t("shop.search.pickup")}</li>
      ) : null}
      {delivery.available ? (
        <li>
          <span>{delivery.eta_min_range ? t("shop.search.deliveryEta", { low: delivery.eta_min_range[0], high: delivery.eta_min_range[1] }) : t("shop.search.delivery")}
            {fee ? <span className="text-ink-subtle"> · {fee[0] === fee[1] ? formatCents(fee[0], locale) : t("shop.search.deliveryFee", { low: formatCents(fee[0], locale), high: formatCents(fee[1], locale) })}</span> : null}</span>
        </li>
      ) : null}
    </ul>
  );
}

export function StoreRow({ store }: { readonly store: SearchResult }) {
  const t = useT();
  const locale = useLocale();
  const facts = [...store.cuisines.slice(0, 3).map((c) => cuisineName(t, c)), t("shop.search.distance", { km: store.distance_km })];
  const status = !store.open_now ? store.opens_at_local ? t("shop.search.opensAt", { time: wallClock(store.opens_at_local, locale) }) : t("shop.search.closed") : store.closes_at_local ? t("shop.search.openUntil", { time: wallClock(store.closes_at_local, locale) }) : t("shop.search.open");
  return (
    <li className="group relative grid gap-x-6 gap-y-1.5 py-5 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h2 className="text-xl leading-6 font-bold break-words text-ink">
          <Link href={`/s/${store.slug}`} className="decoration-line-strong underline-offset-4 group-hover:underline after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus">{store.name}</Link>
        </h2>
        <p className="m-tnum mt-0.5 text-[15px] text-ink-subtle">
          {facts.join(" · ")}{store.price_level ? <> · <span role="img" aria-label={t("shop.search.priceLevel", { level: store.price_level })}>{"$".repeat(store.price_level)}</span></> : null}
          {store.service_fee_cents > 0 ? ` · ${t("shop.store.serviceFee", { fee: formatCents(store.service_fee_cents, locale) })}` : null}
        </p>
      </div>
      <p className="m-tnum flex items-center gap-2 text-[15px] text-ink-muted sm:self-start sm:leading-6"><StatusDot tone={store.open_now ? "success" : "neutral"} />{status}</p>
      {store.open_now ? <Ways store={store} /> : null}
      {store.matched_items && store.matched_items.length > 0 ? <p className="text-[15px] text-ink-muted sm:col-start-1">{t("shop.search.matches", { items: formatList(store.matched_items.map((i) => i.name), locale) })}</p> : null}
    </li>
  );
}
