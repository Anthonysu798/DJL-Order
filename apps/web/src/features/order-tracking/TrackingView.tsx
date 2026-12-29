// The loaded tracking page (07 UX-007), as the approved design lays it out: the status card, then what the order needs
// from the customer (a choice, the way to the counter, updates), with the bill beside it. A stage change is announced
// once, politely (UX-007 AC); polling refreshes are silent.
"use client";
import type { NoCourierChoice } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Notice } from "@maple/ui";
import { useEffect, useRef, useState } from "react";
import { useCustomer } from "../shop-shell/index.ts";
import { CancelOrder } from "./CancelOrder.tsx";
import { NoCourierPanel } from "./NoCourierPanel.tsx";
import { OrderAgain } from "./OrderAgain.tsx";
import { OrderBill } from "./OrderBill.tsx";
import { OrderUpdates } from "./OrderUpdates.tsx";
import { RateOrder } from "./RateOrder.tsx";
import { StatusCard, statusWords } from "./StatusCard.tsx";
import { AlternativesPanel, CarrierRow, PickupPlace } from "./TrackingParts.tsx";
import { trackingView, type CancelResult, type TrackedOrder } from "./trackingModel.ts";

export interface TrackingViewProps {
  readonly orderId: string;
  readonly order: TrackedOrder;
  readonly timeZone: string;
  /** Falls back to the code the checkout remembered when the status has none. */
  readonly code: string | null;
  readonly token: string | null;
  readonly staleSinceMs: number | null;
  readonly assistant: "CHATGPT" | "CLAUDE" | "other" | null;
  readonly cancelResult: CancelResult | null;
  readonly onCancelResult: (result: CancelResult) => void;
  /** Set once the customer has chosen what to do without a courier; null in the callback = the order changed first. */
  readonly courierChoice: NoCourierChoice | null;
  readonly onCourierChoice: (choice: NoCourierChoice | null) => void;
  readonly onGone: () => void;
}

function useStageAnnouncement(stage: string, text: string): string {
  const [said, setSaid] = useState("");
  const last = useRef(stage);
  useEffect(() => {
    if (last.current === stage) return;
    last.current = stage;
    setSaid(text);
  }, [stage, text]);
  return said;
}

/** Notices keep the look they have everywhere; only the corners follow this page's cards. */
const NOTE = "trk-note rounded-[14px]";

export function TrackingView(props: TrackingViewProps) {
  const { orderId, order, timeZone, token, staleSinceMs, assistant, cancelResult } = props;
  const t = useT();
  const locale = useLocale();
  // Signed in or not is the frame's to know; outside it (and until it knows) nobody is.
  const customer = useCustomer();
  const view = trackingView(order);
  const store = order.store_name;
  const announcement = useStageAnnouncement(order.stage, statusWords(t, order, view).title);
  const carried = order.courier_name && !order.no_courier && !view.final && view.line === "delivery" ? order.courier_name : null;
  return (
    <div className="cols">
      <div className="trk">
        <p aria-live="polite" className="cx-sr">{announcement}</p>
        {staleSinceMs !== null ? <Notice tone="warning" className={NOTE}>{t("track.stale", { time: formatClock(new Date(staleSinceMs), locale, timeZone) })}</Notice> : null}
        {cancelResult ? <Notice tone="info" className={NOTE}>{t(`track.cancel.result.${cancelResult.result}`, { store })}</Notice> : null}
        {props.courierChoice && !view.showPickupCode && !view.final ? <Notice tone="info" className={NOTE}>{t(`track.noCourier.result.${props.courierChoice}`)}</Notice> : null}
        <StatusCard orderId={orderId} order={order} view={view} code={props.code} timeZone={timeZone} />
        {order.stage === "COMPLETED" || order.stage === "DELIVERED" ? <RateOrder orderId={orderId} token={token} storeName={store} /> : null}
        {order.no_courier ? <NoCourierPanel orderId={orderId} token={token} storeName={store} onDone={props.onCourierChoice} onGone={props.onGone} /> : null}
        {order.pickup_address ? <PickupPlace address={order.pickup_address} storeName={store} /> : null}
        {carried ? <CarrierRow name={carried} storeName={store} ownDriver={view.ownDriver} /> : null}
        <OrderUpdates orderId={orderId} token={token} ended={view.final} />
        {order.alternatives ? <AlternativesPanel stores={order.alternatives} /> : null}
        {assistant ? <p className="m trk-chat">{t(`track.returnTo.${assistant}`)}</p> : null}
      </div>
      <OrderBill orderId={orderId} order={order} view={view} timeZone={timeZone}
        cancel={view.canCancel ? <CancelOrder orderId={orderId} token={token} storeName={store} onResult={props.onCancelResult} onGone={props.onGone} /> : null}
        again={customer ? <OrderAgain orderId={orderId} /> : null} />
    </div>
  );
}
