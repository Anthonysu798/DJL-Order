// One restaurant in the results: is it open, how far, how it can reach you, and what it has of what you asked for.
"use client";
import type { SearchResult } from "@maple/contracts";
import { formatCents, formatClock, formatList, useLocale, useT } from "@maple/i18n";
import { cx } from "@maple/ui";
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
    <ul className="m-tnum flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-ink">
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
    <li className="m-card m-lift m-glow m-reveal group flex items-start justify-between gap-4 p-5 sm:p-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <h2 className="font-display text-[26px] leading-tight font-medium tracking-[-0.01em] break-words text-ink">
            <Link href={`/s/${store.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none after:rounded-[26px] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus">{store.name}</Link>
          </h2>
          <p className="m-tnum mt-0.5 text-[15px] text-ink-subtle">
            {facts.join(" · ")}{store.price_level ? <> · <span role="img" aria-label={t("shop.search.priceLevel", { level: store.price_level })}>{"$".repeat(store.price_level)}</span></> : null}
          </p>
        </div>
        {store.open_now ? <Ways store={store} /> : null}
        {store.matched_items && store.matched_items.length > 0 ? <p className="text-sm text-ink-muted">{t("shop.search.matches", { items: formatList(store.matched_items.map((i) => i.name), locale) })}</p> : null}
      </div>
      <p className={cx("m-tnum hidden shrink-0 rounded-full px-3 py-1.5 text-sm min-[480px]:block", store.open_now ? "bg-success-wash text-success" : "bg-sunken text-ink-muted")}>{status}</p>
      {!store.open_now ? <span className="sr-only min-[480px]:hidden">{status}</span> : null}
    </li>
  );
}
