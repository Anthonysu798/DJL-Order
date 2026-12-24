// The loaded tracking page (07 UX-007): what is happening, the time or code, the steps and the place; the bill beside it;
// then the actions. A stage change is announced once, politely (UX-007 AC); polling refreshes are silent.
"use client";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { buttonVariants, Notice } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NoCourierChoice } from "@maple/contracts";
import { BillPart, DetailsPart, LeadPart, PART, SplitSheet } from "../plain-page/index.ts";
import { CancelOrder } from "./CancelOrder.tsx";
import { NoCourierPanel } from "./NoCourierPanel.tsx";
import { OrderUpdates } from "./OrderUpdates.tsx";
import { AlternativesPanel, OrderBill, PickupPlace, StatusBlock, statusWords } from "./TrackingParts.tsx";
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
  const receipt = order.charged === "AUTHORIZED_HOLD" || order.charged === "NOT_CHARGED" ? null : `/o/${props.orderId}/receipt`;
  return (
    <SplitSheet>
      <LeadPart>
        <p aria-live="polite" className="sr-only">{announcement}</p>
        {staleSinceMs !== null ? (
          <Notice tone="warning" className="mb-6"><span className="m-tnum">{t("track.stale", { time: formatClock(new Date(staleSinceMs), locale, timeZone) })}</span></Notice>
        ) : null}
        {cancelResult ? <Notice tone="info" className="mb-6">{t(`track.cancel.result.${cancelResult.result}`, { store })}</Notice> : null}
        {props.courierChoice && !view.showPickupCode && !view.final ? <Notice tone="info" className="mb-6">{t(`track.noCourier.result.${props.courierChoice}`)}</Notice> : null}
        <StatusBlock order={order} view={view} code={props.code} timeZone={timeZone} />
        <div className="mt-8 -mb-8">
          {order.no_courier ? <NoCourierPanel orderId={props.orderId} token={token} storeName={store} onDone={props.onCourierChoice} onGone={props.onGone} /> : null}
          {order.pickup_address ? <PickupPlace address={order.pickup_address} /> : null}
          {order.alternatives ? <AlternativesPanel stores={order.alternatives} /> : null}
        </div>
      </LeadPart>
      <BillPart><OrderBill order={order} view={view} timeZone={timeZone} receipt={receipt} /></BillPart>
      <DetailsPart>
        <OrderUpdates orderId={props.orderId} token={token} ended={view.final} />
        <div className={PART}>
          <div className="flex flex-wrap gap-2">
            <Link href={`/help/orders/${props.orderId}`} className={buttonVariants({ variant: "secondary", shape: "key" })}>{t("track.actions.help")}</Link>
            {view.canCancel ? <CancelOrder orderId={props.orderId} token={token} storeName={store} onResult={props.onCancelResult} onGone={props.onGone} /> : null}
          </div>
          {assistant ? <p className="mt-4 max-w-[56ch] text-sm text-ink-subtle">{t(`track.returnTo.${assistant}`)}</p> : null}
        </div>
      </DetailsPart>
    </SplitSheet>
  );
}
