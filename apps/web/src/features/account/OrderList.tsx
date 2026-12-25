// The person's orders, newest first, wherever they were placed (site or chat). Amounts and stages are the server's.
// This is the short list inside the account page; /account/orders (features/order-history) is the full page. Drawn with
// the customer site's shared classes (features/shop-kit).
"use client";
import type { AccountOrders } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import Link from "next/link";
import { useState } from "react";
import { accountApi } from "./accountApi.ts";
import { OrderAgainResult, useOrderAgain } from "./OrderAgain.tsx";

type Order = AccountOrders["orders"][number];
const link = "wb-lk inline-flex min-h-11 items-center text-[15px]";

function OrderRow({ order: o, timeZone }: { readonly order: Order; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const store = o.store_name;
  const again = useOrderAgain(o.order_id);
  return (
    <li className="wb-row flex-wrap items-start">
      <div className="wb-tx">
        <b className="break-words">{store}</b>
        <span className="text-ink">{t(`track.stage.${o.stage}`, { store })}</span>
        <span className="break-words">{o.items_summary}</span>
        <span><time dateTime={o.placed_at}>{formatScheduled(o.placed_at, locale, timeZone)}</time></span>
      </div>
      <p className="ml-auto text-base font-semibold whitespace-nowrap">{formatCents(o.total_cents, locale)}</p>
      <p className="flex basis-full flex-wrap gap-x-5">
        <Link href={`/o/${o.order_id}`} aria-label={t("account.orders.viewFrom", { store })} className={link}>{t("account.orders.view")}</Link>
        <Link href={`/help/orders/${o.order_id}`} aria-label={t("account.orders.helpWith", { store })} className={link}>{t("account.orders.help")}</Link>
        <Link href={`/o/${o.order_id}/receipt`} aria-label={t("account.orders.receiptFrom", { store })} className={link}>{t("track.receipt.view")}</Link>
        {o.store_slug === "unknown" ? null : (
          <button type="button" aria-disabled={again.state.kind === "busy"} aria-label={t("account.orders.againFrom", { store })} className={link} onClick={() => void again.start()}>{t("account.orders.again")}</button>
        )}
      </p>
      {again.state.kind === "idle" ? null : <div className="basis-full"><OrderAgainResult state={again.state} storeSlug={o.store_slug} /></div>}
    </li>
  );
}

export function OrderList({ first, timeZone }: { readonly first: AccountOrders; readonly timeZone: string }) {
  const t = useT();
  const [orders, setOrders] = useState(first.orders);
  const [cursor, setCursor] = useState(first.next_cursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const more = async () => {
    if (!cursor || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const page = await accountApi.orders(cursor);
      setOrders((x) => [...x, ...page.orders]);
      setCursor(page.next_cursor);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="account-orders">
      <div className="sec-h"><h2 id="account-orders">{t("account.orders.title")}</h2></div>
      {orders.length === 0 ? (
        <div className="wb-card wb-empty">
          <h3>{t("account.orders.emptyTitle")}</h3>
          <p>{t("account.orders.emptyBody")}</p>
          <Link href="/search" className="btn k d press">{t("account.orders.find")}</Link>
        </div>
      ) : (
        <ul className="wb-card">{orders.map((o) => <OrderRow key={o.order_id} order={o} timeZone={timeZone} />)}</ul>
      )}
      {cursor ? <div className="wb-act"><button type="button" className="btn w d press" aria-disabled={busy} onClick={() => void more()}>{t("account.orders.more")}</button></div> : null}
      {failed ? <p role="alert" className="m wb-red mt-2 font-medium">{t("account.orders.failed")}</p> : null}
    </section>
  );
}
