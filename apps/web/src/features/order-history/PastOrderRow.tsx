// One finished order in the list: the restaurant, what was ordered, when, how it ended, the total the server gives, and
// what can be done with it. "Order again" replaces the cart the way it does everywhere (features/account OrderAgain).
"use client";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Icon, RepeatIcon } from "@maple/ui";
import Link from "next/link";
import { OrderAgainResult, useOrderAgain } from "../account/index.ts";
import { clockWithZone } from "./orderDates.ts";
import { hasReceipt, initialOf, tagLook, type PastOrder } from "./orderStages.ts";

export function PastOrderRow({ order: o, timeZone }: { readonly order: PastOrder; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const again = useOrderAgain(o.order_id);
  const store = o.store_name;
  const day = formatDay(o.placed_at, locale, timeZone);
  const receipt = hasReceipt(o.stage);
  const look = tagLook(o.stage);
  return (
    <li className="wb-orow">
      <span className="wb-logo" aria-hidden="true">{initialOf(store)}</span>
      <div className="wb-o-main"><b>{store}</b><span>{o.items_summary}</span></div>
      <time className="wb-o-when" dateTime={o.placed_at}><span>{day}</span><span>{clockWithZone(o.placed_at, locale, timeZone)}</span></time>
      <span className={look ? `wb-tag wb-o-st ${look}` : "wb-tag wb-o-st"}>{t(`history.past.status.${o.stage}`)}</span>
      <div className="wb-o-tot"><b>{formatCents(o.total_cents, locale)}</b></div>
      <div className="wb-acts">
        {o.store_slug === "unknown" ? null : (
          <button type="button" className="btn w d press wb-sm" aria-disabled={again.state.kind === "busy"} aria-label={t("history.past.againFrom", { store, day })} onClick={() => void again.start()}>
            <Icon icon={RepeatIcon} className="i s" />{t("history.past.again")}
          </button>
        )}
        {receipt
          ? <Link className="btn wb-ghost press wb-sm" href={`/o/${o.order_id}/receipt`} aria-label={t("history.past.receiptFrom", { store, day })}>{t("history.past.receipt")}</Link>
          : <Link className="btn wb-ghost press wb-sm" href={`/o/${o.order_id}`} aria-label={t("history.past.detailsFrom", { store, day })}>{t("history.past.details")}</Link>}
        <Link className="btn wb-ghost press wb-sm" href={`/help/orders/${o.order_id}`} aria-label={t("history.past.helpWith", { store, day })}>{t("history.past.help")}</Link>
      </div>
      <div className="wb-o-res"><OrderAgainResult state={again.state} storeSlug={o.store_slug} /></div>
    </li>
  );
}
