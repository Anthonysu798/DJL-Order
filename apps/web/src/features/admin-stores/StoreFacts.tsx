// What the reviewer compares with the outside world: address, what the store offers, and five prices.
"use client";
import type { AdminStoreDetail } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Panel } from "@maple/ui";
import type { ReactNode } from "react";

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return <div className="grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[160px_minmax(0,1fr)]"><dt className="text-sm text-ink-subtle">{label}</dt><dd className="text-[15px] break-words text-ink">{children}</dd></div>;
}

export function StoreFacts({ store }: { readonly store: AdminStoreDetail }) {
  const t = useT();
  const offers = [store.accepts_pickup ? t("admin.stores.pickup") : null, store.accepts_delivery ? t("admin.stores.delivery") : null].filter((x) => x !== null);
  return (
    <Panel title={t("admin.stores.facts")}>
      <dl className="-my-3 divide-y divide-line">
        <Fact label={t("admin.stores.merchant")}>{store.merchant_name}</Fact>
        <Fact label={t("admin.stores.address")}>{store.address_line1}, {store.city}, {store.province} <span className="whitespace-nowrap">{store.postal_code}</span></Fact>
        <Fact label={t("admin.stores.fulfillment")}>{offers.length ? offers.join(" · ") : t("admin.stores.none")}</Fact>
        {store.pickup_instructions ? <Fact label={t("admin.stores.instructions")}>{store.pickup_instructions}</Fact> : null}
        <Fact label={t("admin.stores.orders")}>{t(store.order_source === "POS" ? "admin.stores.pos" : "admin.stores.direct")}</Fact>
        <Fact label={t("admin.stores.items")}>
          {t("admin.stores.itemCount", { count: store.item_count })}
          {store.items_without_allergens > 0 ? <span className="block text-sm text-ink-subtle">{t("admin.stores.noAllergens", { count: store.items_without_allergens })}</span> : null}
        </Fact>
        {store.review_note ? <Fact label={t("admin.stores.lastNote")}><span className="whitespace-pre-line">{store.review_note}</span></Fact> : null}
      </dl>
    </Panel>
  );
}

export function SamplePrices({ store }: { readonly store: AdminStoreDetail }) {
  const t = useT();
  const locale = useLocale();
  if (store.sample_items.length === 0) return null;
  return (
    <Panel title={t("admin.stores.sample")} description={t("admin.stores.sampleHint")}>
      <ul className="-my-2.5 divide-y divide-line">
        {store.sample_items.map((i, n) => (
          <li key={`${n}-${i.name}`} className="flex items-baseline justify-between gap-4 py-2.5 text-[15px] text-ink">
            <span className="min-w-0 break-words">{i.name}</span><span className="m-tnum shrink-0 text-right font-medium">{formatCents(i.price_cents, locale)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
