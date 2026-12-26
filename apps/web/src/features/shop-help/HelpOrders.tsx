// "Which order is it about?": the customer's newest orders, each a link to that order's own help page (or to the order
// page, for a topic whose answer is there). Names and summaries are other people's text: shown as text, cut to a line.
"use client";
import { FALLBACK_TIME_ZONE, formatCents, formatDay, formatScheduled, useLocale, useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import { useId } from "react";
import { useOnline } from "../connectivity/index.ts";
import { isLive, liveOrder, segmentsOf, stageKey, type HelpOrder, type HelpOrdersState } from "./helpOrders.ts";

/** How many orders a card offers before it points to the full list. */
const SHOWN = 5;
const SIDE_SHOWN = 3;

const initialOf = (name: string): string => ([...name.trim()][0] ?? "").toLocaleUpperCase();
const helpHref = (o: HelpOrder): string => `/help/orders/${o.order_id}`;
const orderHref = (o: HelpOrder): string => `/o/${o.order_id}`;

function OrderRow({ order: o, to }: { readonly order: HelpOrder; readonly to: "report" | "order" }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li>
      <Link className="hp-ir" href={to === "report" ? helpHref(o) : orderHref(o)}>
        <span className="hp-oi" aria-hidden="true">{initialOf(o.store_name)}</span>
        <span className="hp-ir-t">
          <b><span>{o.store_name}</span>{isLive(o.stage) ? <span className="hp-pill">{t(stageKey(o.stage))}</span> : null}</b>
          <span>{o.items_summary}</span>
          <span><time dateTime={o.placed_at}>{formatScheduled(o.placed_at, locale, FALLBACK_TIME_ZONE)}</time></span>
        </span>
        <span className="p">{formatCents(o.total_cents, locale)}</span>
        <Icon icon={ArrowRight01Icon} className="i s" />
      </Link>
    </li>
  );
}

function RowsLoading({ rows, side = false }: { readonly rows: number; readonly side?: boolean }) {
  const t = useT();
  return (
    <div aria-busy="true">
      <span className="cx-sr" role="status">{t("help.orders.loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={side ? "hp-rq" : "hp-ir"} aria-hidden="true">
          {side ? null : <span className="sk hp-oi" />}
          <div className="hp-ir-t"><span className="sk t" /><span className="sk t" /></div>
        </div>
      ))}
    </div>
  );
}

interface PickerProps { readonly state: HelpOrdersState; readonly retry: () => void; readonly to: "report" | "order" }

function PickerBody({ state, retry, to }: PickerProps) {
  const t = useT();
  const online = useOnline();
  if (state.kind === "loading") return <RowsLoading rows={3} />;
  if (state.kind === "guest") {
    return (
      <div className="hp-it-msg">
        <p>{t("help.orders.signInBody")}</p>
        <Link className="btn k d press" href="/account">{t("help.orders.signIn")}</Link>
        <p>{t("help.orders.guest")}</p>
      </div>
    );
  }
  if (state.kind === "failed") {
    return (
      <div className="hp-it-msg" role="alert">
        <p>{t(state.offline || !online ? "help.orders.offline" : "help.orders.failed")}</p>
        <button type="button" className="btn w d press" onClick={retry}>{t("common.actions.retry")}</button>
      </div>
    );
  }
  if (state.orders.length === 0) return <div className="hp-it-msg"><p>{t("help.orders.empty")}</p><p>{t("help.orders.guest")}</p></div>;
  return (
    <>
      <ul>{state.orders.slice(0, SHOWN).map((o) => <OrderRow key={o.order_id} order={o} to={to} />)}</ul>
      <div className="hp-it-ft">
        <span>{t("help.orders.recent")}</span>
        {state.more || state.orders.length > SHOWN ? <Link className="hp-lk" href="/account/orders">{t("help.orders.all")}<Icon icon={ArrowRight01Icon} className="i s" /></Link> : null}
      </div>
    </>
  );
}

/** The card inside a topic's answers. */
export function HelpOrderPicker(props: PickerProps) {
  const t = useT();
  const id = useId();
  return (
    <section className="hp-card hp-it" aria-labelledby={id}>
      <h3 id={id}>{t(props.to === "report" ? "help.orders.pick" : "help.orders.open")}</h3>
      <PickerBody {...props} />
    </section>
  );
}

/** On a phone, under the header: the order that is on its way, one tap from its help page. */
export function HelpLiveStrip({ state }: { readonly state: HelpOrdersState }) {
  const t = useT();
  const live = state.kind === "ready" ? liveOrder(state.orders) : null;
  if (!live) return null;
  return (
    <div className="hp-ctx">
      <b>{live.store_name}</b>
      <span className="hp-pill">{t(stageKey(live.stage))}</span>
      <Link className="hp-un" href={helpHref(live)} aria-label={t("help.orders.helpWith", { store: live.store_name })}>{t("help.orders.help")}</Link>
    </div>
  );
}

function LiveCard({ order }: { readonly order: NonNullable<ReturnType<typeof liveOrder>> }) {
  const t = useT();
  return (
    <section>
      <h2>{t("help.side.live")}</h2>
      <div className="hp-card hp-oc">
        <div className="hp-oc-top">
          <span className="hp-oi c" aria-hidden="true">{initialOf(order.store_name)}</span>
          <span><b>{order.store_name}</b><span>{order.items_summary}</span></span>
        </div>
        <div className="tkt-segs" aria-hidden="true">{segmentsOf(order.stage).map((c, i) => <i key={i} className={c} />)}</div>
        <div className="hp-oc-ft">
          <span className="hp-pill">{t(stageKey(order.stage))}</span>
          <Link className="hp-lk" href={orderHref(order)}>{t("help.side.openOrder")}<Icon icon={ArrowRight01Icon} className="i s" /></Link>
        </div>
      </div>
      <Link className="hp-un" href={helpHref(order)}>{t("help.side.getHelp")}</Link>
    </section>
  );
}

function RecentRow({ order: o }: { readonly order: HelpOrder }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="hp-rq">
      <div>
        <b>{o.store_name}</b>
        <span><time dateTime={o.placed_at}>{formatDay(o.placed_at, locale, FALLBACK_TIME_ZONE)}</time> · {t(stageKey(o.stage))}</span>
      </div>
      <Link className="hp-un" href={helpHref(o)} aria-label={t("help.orders.helpWith", { store: o.store_name })}>{t("help.orders.help")}</Link>
    </li>
  );
}

/** The side panel's orders: the one on its way, then the newest others. Says nothing when there is nothing to say
 *  (no orders, or they could not be read: the card inside a topic explains and offers to try again). */
export function HelpSideOrders({ state }: { readonly state: HelpOrdersState }) {
  const t = useT();
  if (state.kind === "failed") return null;
  if (state.kind === "loading") return <section><h2>{t("help.side.recent")}</h2><div className="hp-card"><RowsLoading rows={2} side /></div></section>;
  if (state.kind === "guest") {
    return (
      <section>
        <h2>{t("help.side.recent")}</h2>
        <div className="hp-card hp-none">{t("help.side.signIn")}</div>
        <Link className="hp-un" href="/account">{t("help.orders.signIn")}</Link>
      </section>
    );
  }
  const live = liveOrder(state.orders);
  const others = state.orders.filter((o) => o.order_id !== live?.order_id).slice(0, SIDE_SHOWN);
  return (
    <>
      {live ? <LiveCard order={live} /> : null}
      {others.length > 0 ? <section><h2>{t("help.side.recent")}</h2><ul className="hp-card">{others.map((o) => <RecentRow key={o.order_id} order={o} />)}</ul></section> : null}
    </>
  );
}
