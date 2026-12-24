// The order that came out of a payment in this card. What the paying tool returned shows at once; the full order card
// takes its place as soon as get_order_status has it. The assistant learns the order's id, so it can answer questions.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useRef, useState } from "react";
import type { HostBridge, ToolOutcome } from "../../host/index.ts";
import { takeFocus, type PayEnd } from "../../pay/index.ts";
import { isOrderStatus } from "../../payloads/index.ts";
import { OrderTrackerView } from "../order-tracker/OrderTrackerView.tsx";

interface PlacedOrderProps {
  readonly placed: Extract<PayEnd, { kind: "placed" }>;
  readonly storeName: string;
  readonly bridge: HostBridge;
  readonly timeZone: string | undefined;
}

function Summary({ placed, storeName }: Pick<PlacedOrderProps, "placed" | "storeName">) {
  const t = useT();
  const locale = useLocale();
  return (
    <section className="w-root" aria-labelledby="w-placed-title">
      <header className="w-stack">
        <span className="w-small">{storeName} · {t("agent.widget.orderCode", { code: placed.shortCode })}</span>
        <h2 id="w-placed-title" className="w-title">{t("agent.pay.placed")}</h2>
      </header>
      <div className="w-totals">
        <span>{t("agent.quote.total")}</span>
        <span className="w-num w-name">{formatCents(placed.totalCents, locale)}</span>
        <span className="w-small">{t(`agent.charged.${placed.charged}`)}</span>
      </div>
    </section>
  );
}

export function PlacedOrder({ placed, storeName, bridge, timeZone }: PlacedOrderProps) {
  const t = useT();
  const [order, setOrder] = useState<ToolOutcome | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const { orderId, shortCode } = placed;
  useEffect(() => takeFocus(ref.current), []);
  useEffect(() => {
    let live = true;
    void bridge.shareContext({ order_id: orderId, short_code: shortCode, order_placed: true });
    void bridge.callTool("get_order_status", { order_id: orderId }).then((res) => { if (live && res.ok && isOrderStatus(res.data)) setOrder(res); });
    return () => { live = false; };
  }, [bridge, orderId, shortCode]);
  return (
    <div className="w-placed" ref={ref} tabIndex={-1} role="group" aria-label={t("agent.pay.placed")}>
      {order ? <OrderTrackerView outcome={order} bridge={bridge} timeZone={timeZone} /> : <Summary placed={placed} storeName={storeName} />}
    </div>
  );
}
