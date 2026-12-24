// After authorization the webhook creates the order; the page polls until `order_id` appears (03 §5.2 step 6).
// A poll that fails is ignored: we never show a failure for a payment that might have succeeded.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useEffect, useRef, useState } from "react";
import { checkoutApi } from "./checkoutApi.ts";
import { POLL_EVERY_MS, POLL_GIVE_UP_AFTER_MS, pollOutcome, pollPhase, type PollPhase } from "./checkoutModel.ts";

interface Answers {
  readonly onOrder: (review: CheckoutReview & { order_id: string }) => void;
  /** Only while `uncertain`: the provider says the payment went through. */
  readonly onPaid: () => void;
  /** The provider says it never did (only while `uncertain`), or the checkout was closed and no order can follow (EC-243). */
  readonly onUnpaid: (review: CheckoutReview) => void;
}

export function useOrderPoll(checkoutId: string, stage: "off" | "authorized" | "uncertain", answers: Answers): PollPhase {
  const active = stage !== "off";
  const [elapsed, setElapsed] = useState(0);
  const latest = useRef({ ...answers, stage });
  useEffect(() => { latest.current = { ...answers, stage }; }, [answers, stage]);

  useEffect(() => {
    if (!active) return;
    const startedAt = Date.now();
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      const ms = Date.now() - startedAt;
      setElapsed(ms);
      if (ms >= POLL_GIVE_UP_AFTER_MS) return;
      try {
        const review = await checkoutApi.get(checkoutId);
        if (review.order_id) { stopped = true; latest.current.onOrder({ ...review, order_id: review.order_id }); return; }
        const outcome = pollOutcome(review, latest.current.stage === "uncertain", ms);
        if (outcome === "paid") latest.current.onPaid();
        if (outcome === "unpaid") { stopped = true; latest.current.onUnpaid(review); return; }
      } catch { /* offline or a blip: keep polling */ }
      if (!stopped) timer = window.setTimeout(() => void tick(), POLL_EVERY_MS);
    };
    void tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [checkoutId, active]);

  return pollPhase(elapsed);
}
