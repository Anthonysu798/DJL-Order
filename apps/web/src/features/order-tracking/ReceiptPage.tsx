// /o/[id]/receipt (07 UX-007/008): what was charged and by whom, on one sheet that prints or saves as a PDF. Opens with the
// same proof as the order page. Every amount is the server's; the restaurant is the seller (04 §3.1).
"use client";
import type { OrderReceipt } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, buttonVariants, Icon, PrinterIcon } from "@maple/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { PLAIN_WIDTH, PlainHeader } from "../plain-page/index.ts";
import { ReceiptSheet } from "./ReceiptSheet.tsx";
import { trackingApi } from "./trackingApi.ts";
import { LinkInvalid, LoadError, TestOrderNotice, TrackingSkeleton } from "./TrackingStates.tsx";
import { browserTokenEnv, takeTrackingToken } from "./trackingToken.ts";

type State = { readonly kind: "loading" | "invalid" | "error" } | { readonly kind: "ready"; readonly receipt: OrderReceipt };

function useReceipt(orderId: string): { readonly state: State; readonly reload: () => void } {
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const token = takeTrackingToken(browserTokenEnv(), orderId);
    const gone = (e: unknown) => e instanceof ApiFailure && e.status === 404;
    try {
      // An old link: the person may still be signed in.
      const receipt = await trackingApi.receipt(orderId, token).catch((e: unknown) => { if (token && gone(e)) return trackingApi.receipt(orderId, null); throw e; });
      setState({ kind: "ready", receipt });
    } catch (e) {
      setState({ kind: gone(e) ? "invalid" : "error" });
    }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  return { state, reload: () => void load() };
}

export function ReceiptPage({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const { state, reload } = useReceipt(orderId);
  return (
    <div className="m-plain min-h-dvh print:bg-white">
      <div className="print:hidden">{state.kind === "ready" && state.receipt.test_order ? <TestOrderNotice /> : null}<PlainHeader /></div>
      <main id="main" className={`${PLAIN_WIDTH} print:max-w-none print:p-0`}>
        {state.kind === "loading" ? <TrackingSkeleton /> : state.kind === "invalid" ? <LinkInvalid /> : state.kind === "error" ? <LoadError onRetry={reload} /> : null}
        {state.kind === "ready" ? (
          <div className="max-w-[520px] py-8 print:max-w-none print:py-0">
            {state.receipt.test_order ? <p className="mb-4 hidden text-sm print:block">{t("track.testOrder")}</p> : null}
            <ReceiptSheet r={state.receipt} flat />
            <div className="mt-8 flex flex-wrap gap-2 print:hidden">
              <Button variant="primary" shape="key" onClick={() => window.print()}><Icon icon={PrinterIcon} />{t("track.receipt.print")}</Button>
              <Link href={`/o/${orderId}`} className={buttonVariants({ variant: "ghost", shape: "key" })}>{t("track.receipt.back")}</Link>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
