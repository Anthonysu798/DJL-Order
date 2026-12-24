// order-tracker (06 §8) ← get_order_status, cancel_order. What is happening, when, the code to show, and the route.
// It re-reads the order by itself while the card is on screen, so "ready" shows without asking. Cancel asks first.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, ErrorState, Icon, IconButton, LinkToCopy, Notice, RefreshIcon } from "../../controls/index.ts";
import { errorText, type HostBridge, type ToolOutcome } from "../../host/index.ts";
import type { OrderStatus } from "../../payloads/index.ts";
import { Alternatives, OrderFacts, storeZone } from "./OrderFacts.tsx";
import { RouteStrip } from "./RouteStrip.tsx";
import { useOrderActions } from "./useOrderActions.ts";

function Unpaid({ order, onAsk }: { readonly order: OrderStatus; readonly onAsk: () => void }) {
  const t = useT();
  if (order.stage !== "AWAITING_PAYMENT" || !order.link_expired) return null;
  return (
    <>
      <Notice tone="warning">{t("agent.widget.linkRanOut")}</Notice>
      <Button variant="primary" block onClick={onAsk}>{t("agent.widget.newLink")}</Button>
    </>
  );
}

function Payment({ order }: { readonly order: OrderStatus }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="w-totals">
      <span>{order.items_summary}</span>
      <span className="w-num w-name">{formatCents(order.total_cents, locale)}</span>
      <span className="w-small">{t(`agent.charged.${order.charged}`)}</span>
    </div>
  );
}

export function OrderTrackerView({ outcome, bridge, timeZone }: { readonly outcome: ToolOutcome; readonly bridge: HostBridge; readonly timeZone: string | undefined }) {
  const t = useT();
  const { view, busy, error, refresh, cancel } = useOrderActions(bridge, outcome);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const { order } = view;
  if (!order) return view.cancel ? <div className="w-root"><Notice tone="info">{t(`agent.cancel.${view.cancel}`)}</Notice></div> : <ErrorState />;

  const idle = busy === null && view.ref !== null;
  const say = (text: string) => void bridge.sendMessage(text).then((ok) => setFailed(!ok));
  return (
    <section className="w-root" aria-labelledby="w-order-title">
      <header className="w-stack">
        <div className="w-head">
          <span className="w-small">{order.store_name}{order.short_code && ` · ${t("agent.widget.orderCode", { code: order.short_code })}`}</span>
          <IconButton label={t("agent.widget.refresh")} edge aria-busy={busy === "refresh"} disabled={!idle} onClick={refresh}><Icon icon={RefreshIcon} /></IconButton>
        </div>
        <h2 id="w-order-title" className="w-title" aria-live="polite">{t(`agent.stage.${order.stage}`)}</h2>
      </header>
      {order.test_order && <Notice tone="info">{t("agent.widget.testOrder")}</Notice>}
      {view.cancel && <Notice tone="info">{t(`agent.cancel.${view.cancel}`)}</Notice>}
      {order.no_courier && <Notice tone="warning">{t("agent.widget.noCourier")}</Notice>}
      <OrderFacts order={order} timeZone={storeZone(order) ?? timeZone} />
      <Unpaid order={order} onAsk={() => say(t("agent.widget.newLinkMessage"))} />
      {order.stage !== "AWAITING_PAYMENT" && <RouteStrip order={order} />}
      <Alternatives order={order} onOpen={(slug) => say(t("agent.widget.showMenu", { slug }))} />
      <Payment order={order} />
      {(error || failed) && <Notice tone="danger">{errorText(t, error)}</Notice>}
      {blocked && <LinkToCopy url={order.support_url} />}
      {confirming && order.can_cancel ? (
        <div className="w-group-gap" role="group" aria-label={t("agent.widget.cancelConfirm")}>
          <p className="w-name">{t("agent.widget.cancelConfirm")}</p>
          <div className="w-actions">
            <Button onClick={() => setConfirming(false)}>{t("agent.widget.keepOrder")}</Button>
            <Button variant="danger" busy={busy === "cancel"} onClick={() => { cancel(); setConfirming(false); }}>{t("agent.widget.cancelOrder")}</Button>
          </div>
        </div>
      ) : (
        <div className="w-actions">
          <Button onClick={() => void bridge.openLink(order.support_url).then((ok) => setBlocked(!ok))}>{t("agent.widget.support")}</Button>
          {order.can_cancel && <Button disabled={!idle} onClick={() => setConfirming(true)}>{t("agent.widget.cancelOrder")}</Button>}
        </div>
      )}
    </section>
  );
}
