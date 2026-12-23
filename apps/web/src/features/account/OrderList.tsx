// The person's orders, newest first, wherever they were placed (site or chat). Amounts and stages are the server's.
"use client";
import type { AccountOrders } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { Button, buttonVariants, EmptyState, Panel, PickupIcon } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { accountApi } from "./accountApi.ts";
import { OrderAgainResult, useOrderAgain } from "./OrderAgain.tsx";

type Order = AccountOrders["orders"][number];
const link = "inline-flex min-h-11 items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink";

function OrderRow({ order: o, timeZone }: { readonly order: Order; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const store = o.store_name;
  const again = useOrderAgain(o.order_id);
  return (
    <li className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h3 className="font-display text-[19px] font-medium break-words text-ink">{store}</h3>
        <p className="text-[15px] text-ink">{t(`track.stage.${o.stage}`, { store })}</p>
        <p className="mt-0.5 text-[15px] break-words text-ink-muted">{o.items_summary}</p>
        <time dateTime={o.placed_at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(o.placed_at, locale, timeZone)}</time>
      </div>
      <p className="m-tnum font-display text-[19px] font-medium text-ink sm:text-right">{formatCents(o.total_cents, locale)}</p>
      <p className="flex flex-wrap gap-x-5 sm:col-span-2">
        <Link href={`/o/${o.order_id}`} aria-label={t("account.orders.viewFrom", { store })} className={link}>{t("account.orders.view")}</Link>
        <Link href={`/help/orders/${o.order_id}`} aria-label={t("account.orders.helpWith", { store })} className={link}>{t("account.orders.help")}</Link>
        <Link href={`/o/${o.order_id}/receipt`} aria-label={t("account.orders.receiptFrom", { store })} className={link}>{t("track.receipt.view")}</Link>
        {o.store_slug === "unknown" ? null : (
          <button type="button" aria-disabled={again.state.kind === "busy"} aria-label={t("account.orders.againFrom", { store })} className={link} onClick={() => void again.start()}>{t("account.orders.again")}</button>
        )}
      </p>
      <div className="sm:col-span-2"><OrderAgainResult state={again.state} storeSlug={o.store_slug} /></div>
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
    if (!cursor) return;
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
  if (orders.length === 0) {
    return (
      <Panel title={t("account.orders.title")}>
        <EmptyState icon={PickupIcon} title={t("account.orders.emptyTitle")} body={t("account.orders.emptyBody")}
          action={<Link href="/search" className={buttonVariants({ variant: "primary" })}>{t("account.orders.find")}</Link>} />
      </Panel>
    );
  }
  return (
    <Panel title={t("account.orders.title")}>
      <ul className="-my-4 divide-y divide-line">{orders.map((o) => <OrderRow key={o.order_id} order={o} timeZone={timeZone} />)}</ul>
      {cursor ? <Button className="mt-4 self-start" busy={busy} onClick={() => void more()}>{t("account.orders.more")}</Button> : null}
      {failed ? <p role="alert" className="mt-2 text-sm text-danger">{t("account.orders.failed")}</p> : null}
    </Panel>
  );
}
