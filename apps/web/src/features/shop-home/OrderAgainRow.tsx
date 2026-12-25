// "Order again": the signed-in person's own past orders, one per restaurant. The name, the dishes and the total are the
// order's, as the server gives them (an order summary has no item count and no logo, so neither is shown). The total is
// what that order cost; the new cart is priced from today's menu, and anything that changed is said before the cart opens.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import Link from "next/link";
import { useId, type CSSProperties } from "react";
import { initialOf } from "../shop-search/index.ts";
import type { PastOrder } from "./feedModel.ts";
import { useReorder, type ReorderState } from "./useReorder.ts";

/** What the tap led to, under the card. Nothing while idle. */
function ReorderNote({ state, storeSlug }: { readonly state: ReorderState; readonly storeSlug: string }) {
  const t = useT();
  if (state.kind === "idle") return null;
  if (state.kind === "busy") return <p role="status" className="fd-again-st">{t("account.orders.againBusy")}</p>;
  if (state.kind === "failed") return <p role="alert" className="fd-again-st bad">{t("account.orders.againFailed")}</p>;
  if (state.kind !== "changed") return null;
  const { cart, changes } = state.result;
  const empty = cart.lines.length === 0;
  return (
    <div role="status" className="fd-again-chg">
      <b>{t(empty ? "account.orders.nothingLeft" : "account.orders.changedTitle")}</b>
      {empty ? null : <ul>{changes.map((c, n) => <li key={`${n}-${c.item}`}>{t(`account.orders.change.${c.change}`, { item: c.item })}</li>)}</ul>}
      <div><Link href={empty ? `/s/${storeSlug}` : "/cart"} className="btn w press wb-sm">{t(empty ? "account.orders.seeMenu" : "shop.bar.view")}</Link></div>
    </div>
  );
}

function AgainCard({ order }: { readonly order: PastOrder }) {
  const t = useT();
  const locale = useLocale();
  const { state, start } = useReorder(order.order_id);
  const id = useId();
  return (
    <li className="fd-again-w">
      <div className="fd-again">
        <span className="fd-again-av" aria-hidden="true">{initialOf(order.store_name)}</span>
        <div className="fd-again-tx">
          <h3 id={`${id}-name`}>{order.store_name}</h3>
          <p className="m fd-cut">{order.items_summary}</p>
          <p className="m">{formatCents(order.total_cents, locale)}</p>
        </div>
        <button type="button" className="btn plate press wb-sm" id={`${id}-go`} aria-labelledby={`${id}-go ${id}-name`} aria-disabled={state.kind === "busy"} onClick={() => void start()}>{t("feed.again.action")}</button>
      </div>
      <ReorderNote state={state} storeSlug={order.store_slug} />
    </li>
  );
}

export function OrderAgainRow({ orders }: { readonly orders: readonly PastOrder[] }) {
  const t = useT();
  if (orders.length === 0) return null;
  return (
    <section className="sec rise" style={{ "--i": 3 } as CSSProperties} aria-labelledby="fd-again-title">
      <div className="sec-h"><h2 id="fd-again-title">{t("feed.again.title")}</h2></div>
      <ul className="fd-row">{orders.map((o) => <AgainCard key={o.order_id} order={o} />)}</ul>
    </section>
  );
}
