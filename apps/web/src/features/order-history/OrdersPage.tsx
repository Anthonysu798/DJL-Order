// /account/orders: the signed-in person's orders. Those still on their way come first, each with a way to follow it;
// the finished ones follow by month, newest first, with "Order again", the receipt and help. Stages and amounts are the
// server's own; the list has no search, filters or counts because the server's list cannot answer them.
"use client";
import type { AccountOrders } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Alert02Icon, Icon, OfflineIcon } from "@maple/ui";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useOnline } from "../connectivity/index.ts";
import { LiveOrderCard } from "./LiveOrderCard.tsx";
import { byMonth, monthLabel } from "./orderDates.ts";
import { splitOrders, type PastOrder } from "./orderStages.ts";
import { PastOrderRow } from "./PastOrderRow.tsx";
import { useOrderPages, type OrderPages } from "./useOrderPages.ts";
import "./styles/orders.css";

const nth = (i: number) => ({ "--i": i }) as CSSProperties;

function Failed({ pages }: { readonly pages: OrderPages }) {
  const t = useT();
  return (
    <div className="wb-card wb-empty wb-first wb-fail rise" style={nth(1)}>
      <span className="wb-ic" aria-hidden="true"><Icon icon={Alert02Icon} className="i" /></span>
      <h2>{t("history.failed.title")}</h2>
      <p role={pages.failed ? "alert" : undefined}>{t("history.failed.body")}</p>
      <button type="button" className="btn k d lg press" aria-disabled={pages.busy} onClick={() => void pages.load()}>{t(pages.busy ? "history.failed.busy" : "history.failed.retry")}</button>
    </div>
  );
}

function Empty() {
  const t = useT();
  return (
    <div className="wb-card wb-empty wb-first rise" style={nth(1)}>
      <img src="/shop/categories/noodles.png" alt="" width={112} height={112} />
      <h2>{t("history.empty.title")}</h2>
      <p>{t("history.empty.body")}</p>
      <Link className="btn k d lg press" href="/">{t("history.empty.find")}</Link>
    </div>
  );
}

function Past({ past, pages, online, timeZone, order }: { readonly past: readonly PastOrder[]; readonly pages: OrderPages; readonly online: boolean; readonly timeZone: string; readonly order: number }) {
  const t = useT();
  const locale = useLocale();
  return (
    <section className="wb-osec rise" style={nth(order)} aria-labelledby="wb-h-past">
      <h2 className="wb-oh" id="wb-h-past">{t("history.past.title")}</h2>
      {byMonth(past, timeZone).map((g) => (
        <div className="wb-og" key={g.key}>
          <h3 className="wb-om"><span>{monthLabel(g.at, locale, timeZone)}</span></h3>
          <ul className="wb-card wb-olist">{g.rows.map((o) => <PastOrderRow key={o.order_id} order={o} timeZone={timeZone} />)}</ul>
        </div>
      ))}
      {pages.hasMore ? (
        <div className="wb-o-more">
          <button type="button" className="btn w d press" aria-disabled={pages.busy || !online} onClick={() => { if (online) void pages.load(); }}>{t("history.past.more")}</button>
        </div>
      ) : null}
      {pages.failed ? <p role="alert" className="m wb-red wb-o-err">{t("history.past.moreFailed")}</p> : null}
      <p className="cx-sr" role="status">{pages.added > 0 ? t("history.past.loaded", { count: pages.added }) : ""}</p>
    </section>
  );
}

interface Props {
  /** The newest orders, read on the server; null when it could not read them (the page then offers to try again). */
  readonly first: AccountOrders | null;
  /** The list has no zone of each restaurant, so times are stated in this one, with its name beside them. */
  readonly timeZone: string;
}

export function OrdersPage({ first, timeZone }: Props) {
  const t = useT();
  const online = useOnline();
  const pages = useOrderPages(first);
  const { live, past } = splitOrders(pages.orders);
  const nothing = pages.ready && live.length === 0 && past.length === 0 && !pages.hasMore;
  const lead = !pages.ready ? null : nothing ? t("history.lead.empty") : live.length > 0 ? t("history.lead.live", { count: live.length }) : t("history.lead.none");
  return (
    <main id="main" className="main">
      <div className="wb-pg wb-orders">
        <header className="wb-pg-h rise"><h1>{t("history.title")}</h1>{lead ? <p>{lead}</p> : null}</header>
        {online ? null : <p className="wb-o-note" role="status"><Icon icon={OfflineIcon} className="i" /><span>{t("history.offline")}</span></p>}
        {!pages.ready ? <Failed pages={pages} /> : nothing ? <Empty /> : (
          <>
            {live.length > 0 ? (
              <section className="wb-osec rise" style={nth(1)} aria-labelledby="wb-h-live">
                <h2 className="wb-oh" id="wb-h-live">{t("history.live.title")}</h2>
                {live.map((o) => <LiveOrderCard key={o.order_id} order={o} timeZone={timeZone} />)}
              </section>
            ) : null}
            {past.length > 0 || pages.hasMore ? <Past past={past} pages={pages} online={online} timeZone={timeZone} order={live.length > 0 ? 2 : 1} /> : null}
          </>
        )}
      </div>
    </main>
  );
}
