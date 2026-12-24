// /o/[id] — the customer's live order page (07 UX-007, 05 §9.1). The capability comes from `#t=` (see
// trackingToken.ts); the checkout's channel memory adds the order code and "your chat can track this too".
"use client";
import type { NoCourierChoice } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, useT } from "@maple/i18n";
import { Notice } from "@maple/ui";
import { useEffect, useState } from "react";
import { recallOrder, type PlacedOrderMemory } from "../checkout/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { PLAIN_WIDTH, PlainHeader } from "../plain-page/index.ts";
import { LinkInvalid, LoadError, TestOrderNotice, TrackingSkeleton } from "./TrackingStates.tsx";
import { TrackingView } from "./TrackingView.tsx";
import type { CancelResult, TrackedOrder } from "./trackingModel.ts";
import { useTracking } from "./useTracking.ts";

function assistantOf(channel: PlacedOrderMemory["channel"]): "CHATGPT" | "CLAUDE" | "other" | null {
  if (channel === "CHATGPT" || channel === "CLAUDE") return channel;
  return channel === "OTHER_MCP" ? "other" : null;
}

export function TrackingPage({ orderId, first }: { readonly orderId: string; readonly first: TrackedOrder | null }) {
  const t = useT();
  const online = useOnline();
  const { state, token, reload, gone } = useTracking(orderId, first);
  const [memory, setMemory] = useState<PlacedOrderMemory>({ channel: null, code: null });
  const [cancelResult, setCancelResult] = useState<CancelResult | null>(null);
  const [courierChoice, setCourierChoice] = useState<NoCourierChoice | null>(null);
  useEffect(() => { setMemory(recallOrder(orderId)); }, [orderId]);

  const onCancelResult = (result: CancelResult) => { setCancelResult(result); reload(); };

  // The worker makes the change right after the answer, so look again in a moment instead of at the next poll.
  const onCourierChoice = (choice: NoCourierChoice | null) => { setCourierChoice(choice); reload(); setTimeout(reload, 2_500); };

  let body;
  if (state.kind === "loading") body = <TrackingSkeleton />;
  else if (state.kind === "invalid") body = <LinkInvalid />;
  else if (state.kind === "error") body = <LoadError onRetry={reload} />;
  else {
    body = (
      <TrackingView orderId={orderId} order={state.order} timeZone={state.order.store_timezone ?? FALLBACK_TIME_ZONE} code={state.order.short_code ?? memory.code} token={token}
        staleSinceMs={state.stale && online ? state.updatedAtMs : null} assistant={assistantOf(memory.channel)}
        cancelResult={cancelResult} onCancelResult={onCancelResult} courierChoice={courierChoice} onCourierChoice={onCourierChoice} onGone={gone} />
    );
  }

  return (
    <div className="m-plain min-h-dvh">
      {state.kind === "ready" && state.order.test_order ? <TestOrderNotice /> : null}
      <PlainHeader />
      <main id="main" className={PLAIN_WIDTH}>
        {!online ? <Notice tone="offline" className="mt-6">{t("track.offline")}</Notice> : null}
        {body}
      </main>
    </div>
  );
}
