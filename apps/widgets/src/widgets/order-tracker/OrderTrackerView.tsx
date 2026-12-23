// order-tracker (06 §8) ← get_order_status, cancel_order. Route strip, ETA, a large high-contrast pickup code, what was
// charged, Refresh, Cancel (asks first; only when can_cancel) and the support link (ui/open-link).
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, ErrorState, Icon, Notice, RefreshIcon, SupportIcon } from "../../controls/index.ts";
import { formatTime } from "../../format/index.ts";
import type { HostBridge, ToolOutcome } from "../../host/index.ts";
import type { OrderStatus } from "../../payloads/index.ts";
import { RouteStrip } from "./RouteStrip.tsx";
import { useOrderActions } from "./useOrderActions.ts";
import { errorText } from "../../host/index.ts";

function OrderFacts({ order, timeZone }: { readonly order: OrderStatus; readonly timeZone: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const etaKey = order.fulfillment === "PICKUP" ? "agent.quote.ready" : "agent.widget.arrivesAbout";
  return (
    <>
      <p className="w-row__name" role="status">{t(`agent.stage.${order.stage}`)}</p>
      <RouteStrip order={order} />
      {order.eta && <p className="w-muted w-tnum">{t(etaKey, { time: formatTime(order.eta, locale, timeZone) })}</p>}
      {order.pickup_code && (
        <div className="w-stack">
          <span className="w-meta">{t("agent.widget.pickupCode")}</span>
          <span className="w-code">{order.pickup_code}</span>
        </div>
      )}
      {order.pickup_address && <p className="w-muted">{order.pickup_address}</p>}
      <p className="w-muted">{order.items_summary}</p>
      <div className="w-spread">
        <span className="w-meta">{t(`agent.charged.${order.charged}`)}</span>
        <span className="w-price">{formatCents(order.total_cents, locale)}</span>
      </div>
    </>
  );
}

/** The restaurant's zone when the server sent one (a valid-looking IANA name), else the host's (M8 A10). */
function storeZone(order: OrderStatus): string | undefined {
  const z = order.store_timezone;
  return typeof z === "string" && /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){1,2}$/.test(z) ? z : undefined;
}

export function OrderTrackerView({ outcome, bridge, timeZone }: { readonly outcome: ToolOutcome; readonly bridge: HostBridge; readonly timeZone: string | undefined }) {
  const t = useT();
  const { view, busy, error, refresh, cancel } = useOrderActions(bridge, outcome);
  const [confirming, setConfirming] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const { order } = view;
  if (!order) return view.cancel ? <div className="w-root"><Notice tone="info">{t(`agent.cancel.${view.cancel}`)}</Notice></div> : <ErrorState />;

  return (
    <section className="w-root" aria-labelledby="w-order-title">
      <header className="w-head">
        <h2 id="w-order-title" className="w-title">{order.store_name}</h2>
        {order.short_code && <span className="w-meta w-tnum">{t("agent.widget.orderCode", { code: order.short_code })}</span>}
      </header>
      {order.test_order && <Notice tone="warning">{t("agent.widget.testOrder")}</Notice>}
      {view.cancel && <Notice tone="info">{t(`agent.cancel.${view.cancel}`)}</Notice>}
      <OrderFacts order={order} timeZone={storeZone(order) ?? timeZone} />
      {(error || linkFailed) && <Notice tone="danger">{errorText(t, error)}</Notice>}
      {confirming && order.can_cancel ? (
        <div className="w-stack" role="group" aria-label={t("agent.widget.cancelConfirm")}>
          <p className="w-row__name">{t("agent.widget.cancelConfirm")}</p>
          <Button variant="danger" block busy={busy === "cancel"} onClick={() => { cancel(); setConfirming(false); }}>{t("agent.widget.cancelOrder")}</Button>
          <Button variant="ghost" block onClick={() => setConfirming(false)}>{t("agent.widget.keepOrder")}</Button>
        </div>
      ) : (
        <div className="w-inline">
          <Button busy={busy === "refresh"} disabled={busy !== null || !view.ref} onClick={refresh}><Icon icon={RefreshIcon} />{t("agent.widget.refresh")}</Button>
          {order.can_cancel && <Button variant="danger" disabled={busy !== null || !view.ref} onClick={() => setConfirming(true)}>{t("agent.widget.cancelOrder")}</Button>}
          <Button variant="ghost" onClick={() => void bridge.openLink(order.support_url).then((ok) => setLinkFailed(!ok))}>
            <Icon icon={SupportIcon} />{t("agent.widget.support")}
          </Button>
        </div>
      )}
    </section>
  );
}
