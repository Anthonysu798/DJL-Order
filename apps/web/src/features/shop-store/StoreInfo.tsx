// What the "Restaurant info" button opens: where the restaurant is, how it takes orders, and the allergen line. Only
// what the public menu says: it carries no weekly hours and no phone number, so neither is shown.
"use client";
import type { PublicMenuResponse } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { directionsLink } from "../map-link/index.ts";
import { waysOf } from "./menuModel.ts";

interface Props { readonly id: string; readonly store: PublicMenuResponse["store"]; readonly status: string }

export function StoreInfo({ id, store, status }: Props) {
  const t = useT();
  const locale = useLocale();
  const ways = waysOf(store);
  return (
    <div id={id} className="st-info">
      <div>
        <h2>{t("store.info.find")}</h2>
        <p>{store.address ?? `${store.city}, ${store.province}`}</p>
        {/* Only the restaurant's public address goes in the link; a new tab, and the maps site is told nothing about this page. */}
        {store.address ? <p><a href={directionsLink(store.address)} target="_blank" rel="noopener noreferrer">{t("store.info.directions")}</a></p> : null}
      </div>
      <div>
        <h2>{t("store.info.ordering")}</h2>
        {ways ? <p>{t(`store.ways.${ways}`)}</p> : null}
        <p className="m">{status}</p>
        {store.service_fee_cents > 0 ? <p className="m">{t("shop.store.serviceFee", { fee: formatCents(store.service_fee_cents, locale) })}</p> : null}
      </div>
      <div>
        <h2>{t("store.info.good")}</h2>
        <p>{t("shop.store.allergenNote")}</p>
      </div>
    </div>
  );
}
