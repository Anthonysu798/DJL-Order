// The Pay button's state. The one-time code lives in this component's memory only: never in the page, a log, the widget
// state or anything the model reads (06 §5.9b).
import { useCallback, useEffect, useRef, useState } from "react";
import type { HostBridge } from "../host/index.ts";
import type { Quote, SavedPayOffer } from "../payloads/index.ts";
import type { PayEnd, SentBefore } from "./payAnswer.ts";
import { payUntilKnown } from "./payUntilKnown.ts";

/** The same moment at which the server's own answer turns to "still waiting". */
const SLOW_MS = 20_000;

export type PayStep = PayEnd | { readonly kind: "sending"; readonly slow: boolean };

const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

export function useSavedPay(bridge: HostBridge, cartId: string | null, quote: Quote | null, offer: SavedPayOffer | null) {
  const [current, setCurrent] = useState<{ readonly offer: SavedPayOffer; readonly step: PayStep } | null>(null);
  const running = useRef(false); // set in the tap itself, so a second tap finds it before anything is drawn again
  const memory = useRef<{ offer: SavedPayOffer; before: SentBefore } | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  /** What the last tap led to; a new total starts over. */
  const step = current && current.offer === offer ? current.step : null;

  /** Resolves with how it ended; null for a tap that did nothing. */
  const pay = useCallback(async (): Promise<PayEnd | null> => {
    if (!cartId || !quote || !offer || running.current) return null;
    if (step !== null && step.kind !== "unknown") return null;
    running.current = true;
    if (memory.current?.offer !== offer) memory.current = { offer, before: "nothing" };
    setCurrent({ offer, step: { kind: "sending", slow: false } });
    const slow = setTimeout(() => { if (live.current) setCurrent({ offer, step: { kind: "sending", slow: true } }); }, SLOW_MS);
    const args = {
      cart_id: cartId, quote_id: quote.quote_id, quote_hash: quote.quote_hash, payment_method_ref: offer.payment_method_ref, confirm_nonce: offer.confirm_nonce,
    };
    const end = await payUntilKnown({
      ask: () => bridge.callTool("pay_with_saved_method", args), wait: pause, now: () => Date.now(), live: () => live.current, memory: memory.current,
    });
    clearTimeout(slow);
    running.current = false;
    if (end && live.current) setCurrent({ offer, step: end });
    return end;
  }, [bridge, cartId, offer, quote, step]);

  return { step, pay };
}
