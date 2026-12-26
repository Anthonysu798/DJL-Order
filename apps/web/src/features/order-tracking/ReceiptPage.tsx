// /o/[id]/receipt (07 UX-007/008): what was charged and by whom, on one sheet that prints or saves as a PDF. Opens with the
// same proof as the order page. Every amount is the server's; the restaurant is the seller (04 §3.1). The page sits in
// the customer frame (app/o/[id]/receipt/page.tsx wraps it); on paper only the receipt is left (styles/receipt.css).
"use client";
import type { OrderReceipt } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ArrowLeft01Icon, ArrowRight01Icon, Icon, PrinterIcon } from "@maple/ui";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ApiFailure } from "../api/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { ReceiptSheet } from "./ReceiptSheet.tsx";
import { ReceiptError, ReceiptSkeleton, ReceiptUnavailable } from "./ReceiptStates.tsx";
import { trackingApi } from "./trackingApi.ts";
import { browserTokenEnv, takeTrackingToken } from "./trackingToken.ts";
import "./styles/receipt.css";

type State = { readonly kind: "loading" | "invalid" | "error" } | { readonly kind: "ready"; readonly receipt: OrderReceipt };

function useReceipt(orderId: string): { readonly state: State; readonly reload: () => void } {
  const [state, setState] = useState<State>({ kind: "loading" });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current; // a newer read wins; an older answer is dropped
    setState({ kind: "loading" });
    const token = takeTrackingToken(browserTokenEnv(), orderId);
    const gone = (e: unknown) => e instanceof ApiFailure && e.status === 404;
    try {
      // An old link: the person may still be signed in.
      const receipt = await trackingApi.receipt(orderId, token).catch((e: unknown) => { if (token && gone(e)) return trackingApi.receipt(orderId, null); throw e; });
      if (mine === seq.current) setState({ kind: "ready", receipt });
    } catch (e) {
      if (mine === seq.current) setState({ kind: gone(e) ? "invalid" : "error" });
    }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  const reload = useCallback(() => { void load(); }, [load]);
  return { state, reload };
}

/** A load that failed while the browser was offline is asked again as soon as it is back. */
function useRetryWhenBack(online: boolean, failed: boolean, reload: () => void): void {
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && failed) reload();
    wasOnline.current = online;
  }, [online, failed, reload]);
}

function Loaded({ orderId, receipt }: { readonly orderId: string; readonly receipt: OrderReceipt }) {
  const t = useT();
  return (
    <div className="rcp-cols">
      {/* data-print-only: on paper this block is all that is left (app/globals.css). */}
      <div className="rcp-card rise" data-print-only>
        {receipt.test_order ? <p className="rcp-test"><span className="wb-tag g">{t("track.testOrder")}</span></p> : null}
        <ReceiptSheet r={receipt} flat />
      </div>
      <div className="rcp-side rise" style={{ "--i": 1 } as CSSProperties} role="group" aria-label={t("receipt.actions.label")}>
        <button type="button" className="btn k d lg press wb-wide" onClick={() => window.print()}><Icon icon={PrinterIcon} className="i" />{t("track.receipt.print")}</button>
        <Link href={`/help/orders/${orderId}`} className="rcp-row">{t("receipt.actions.help")}<Icon icon={ArrowRight01Icon} className="i s" /></Link>
      </div>
    </div>
  );
}

export function ReceiptPage({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const online = useOnline();
  const { state, reload } = useReceipt(orderId);
  useRetryWhenBack(online, state.kind === "error", reload);
  return (
    <main id="main" className="main rcp-pg">
      {state.kind === "invalid" ? null : <Link href={`/o/${orderId}`} className="back-l"><Icon icon={ArrowLeft01Icon} className="i s" />{t("track.receipt.back")}</Link>}
      {state.kind === "loading" ? <ReceiptSkeleton /> : null}
      {state.kind === "invalid" ? <ReceiptUnavailable /> : null}
      {state.kind === "error" ? <ReceiptError onRetry={reload} offline={!online} /> : null}
      {state.kind === "ready" ? <Loaded orderId={orderId} receipt={state.receipt} /> : null}
    </main>
  );
}
