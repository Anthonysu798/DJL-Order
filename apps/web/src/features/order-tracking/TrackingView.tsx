// The loaded tracking page (07 UX-007): status + route strip, pickup code, what was ordered with the all-in total,
// then the actions. A stage change is announced once, politely (UX-007 AC); polling refreshes are silent.
"use client";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Banner, buttonVariants, SupportIcon, Icon, InvoiceIcon } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NoCourierChoice } from "@maple/contracts";
import { CancelOrder } from "./CancelOrder.tsx";
import { NoCourierPanel } from "./NoCourierPanel.tsx";
import { OrderUpdates } from "./OrderUpdates.tsx";
import { AlternativesPanel, HandoverCodePanel, OrderPanel, PickupPlace, StatusBlock, statusWords } from "./TrackingParts.tsx";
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

export function TrackingView(props: TrackingViewProps) {
  const { order, timeZone, token, staleSinceMs, assistant, cancelResult } = props;
  const t = useT();
  const locale = useLocale();
  const view = trackingView(order);
  const store = order.store_name;
  const announcement = useStageAnnouncement(order.stage, statusWords(t, order, view).title);
  return (
    <>
      <p aria-live="polite" className="sr-only">{announcement}</p>
      {staleSinceMs !== null ? (
        <Banner tone="warning" className="mt-4">
          <span className="m-tnum">{t("track.stale", { time: formatClock(new Date(staleSinceMs), locale, timeZone) })}</span>
        </Banner>
      ) : null}
      <StatusBlock order={order} view={view} code={props.code} timeZone={timeZone} />
      {cancelResult ? <Banner>{t(`track.cancel.result.${cancelResult.result}`, { store })}</Banner> : null}
      {view.showPickupCode && order.pickup_code ? <HandoverCodePanel code={order.pickup_code} at="counter" /> : null}
      {order.pickup_address ? <PickupPlace address={order.pickup_address} /> : null}
      {view.showDropoffCode && order.dropoff_code ? <HandoverCodePanel code={order.dropoff_code} at="door" /> : null}
      {props.courierChoice && !view.showPickupCode && !view.final ? <Banner>{t(`track.noCourier.result.${props.courierChoice}`)}</Banner> : null}
      {order.no_courier ? (
        <NoCourierPanel orderId={props.orderId} token={token} storeName={store} onDone={props.onCourierChoice} onGone={props.onGone} />
      ) : null}
      <OrderUpdates orderId={props.orderId} token={token} ended={view.final} />
      {order.alternatives ? <AlternativesPanel stores={order.alternatives} /> : null}
      <OrderPanel order={order} view={view} timeZone={timeZone} />
      <div className="flex flex-wrap gap-2">
        {view.canCancel ? (
          <CancelOrder orderId={props.orderId} token={token} storeName={store} onResult={props.onCancelResult} onGone={props.onGone} />
        ) : null}
        {order.charged === "AUTHORIZED_HOLD" || order.charged === "NOT_CHARGED" ? null : (
          <Link href={`/o/${props.orderId}/receipt`} className={buttonVariants({ variant: "secondary" })}><Icon icon={InvoiceIcon} />{t("track.receipt.view")}</Link>
        )}
        <Link href={`/help/orders/${props.orderId}`} className={buttonVariants({ variant: "secondary" })}>
          <Icon icon={SupportIcon} />{t("track.actions.help")}
        </Link>
      </div>
      {assistant ? <p className="text-[15px] text-ink-muted">{t(`track.returnTo.${assistant}`)}</p> : null}
    </>
  );
}
