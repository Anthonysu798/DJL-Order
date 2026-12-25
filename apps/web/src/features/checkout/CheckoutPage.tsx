// /c/[id] — the public checkout page (03 §5, 07 UX-006). It stands outside the shop frame (no side rail, no tabs): its own
// slim bar and a `cx` root for the customer site's kit, as the approved Checkout board draws it.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetOrderedCart } from "../cart-memory/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { MachineDraftedNotice } from "../language-picker/index.ts";
import { rememberOrder } from "./channelMemory.ts";
import { orderHref } from "./orderLink.ts";
import { CheckoutFoot, CheckoutTop, storeBack } from "./CheckoutChrome.tsx";
import { CoNotice } from "./CheckoutControls.tsx";
import { endedProblem } from "./checkoutErrors.ts";
import { createActionKeys } from "./checkoutModel.ts";
import { CheckoutReady } from "./CheckoutReady.tsx";
import { CheckoutSkeleton, ProblemState } from "./CheckoutStates.tsx";
import { useCheckoutLoad } from "./useCheckoutLoad.ts";
import "./styles/checkout.css";

/** A checkout that already has an order goes straight to it (07 UX-006: COMPLETED re-open). */
function OrderRedirect({ review }: { readonly review: CheckoutReview }) {
  const router = useRouter();
  useEffect(() => {
    if (!review.order_id) return;
    rememberOrder(review.order_id, review);
    forgetOrderedCart(review.checkout_id);
    router.replace(orderHref(review.order_id, review.tracking_token));
  }, [review, router]);
  return <CheckoutSkeleton />;
}

interface Props {
  readonly checkoutId: string;
  /** What the server could already read with this browser's cookie. */
  readonly first: CheckoutReview | null;
  /** Back from the bank's page (`?paid=1`). */
  readonly paidReturn: boolean;
}

export function CheckoutPage({ checkoutId, first, paidReturn }: Props) {
  const t = useT();
  const online = useOnline();
  const [keys] = useState(() => createActionKeys());
  const { state, reload, setReview, setProblem, returnedFromPayment } = useCheckoutLoad(checkoutId, keys, first, paidReturn);
  const review = state.kind === "ready" ? state.review : null;
  const blocked = review ? endedProblem(review) : null;

  let body;
  if (state.kind === "loading") body = <CheckoutSkeleton />;
  else if (state.kind === "problem") body = <ProblemState problem={state.problem} checkoutId={checkoutId} onRetry={() => void reload()} />;
  else if (state.review.order_id) body = <OrderRedirect review={state.review} />;
  else if (blocked) body = <ProblemState problem={blocked} checkoutId={checkoutId} onRetry={() => void reload()} />;
  else {
    // Coming back from the bank's page says nothing about the outcome; only the provider's answer does.
    const paid = state.review.payment_received === true || state.review.status === "COMPLETED";
    body = <CheckoutReady review={state.review} keys={keys} setReview={setReview} onProblem={setProblem}
      resume={paid ? "authorized" : returnedFromPayment ? "uncertain" : null} />;
  }

  const test = review !== null && !review.livemode;
  const back = review ? storeBack(review) : null;
  // A focused field is never hidden under the bar or the phone's Pay bar: styles/checkout.css gives it room (WCAG 2.4.11).
  return (
    <div className={test ? "cx co-app co-testing m-plain" : "cx co-app m-plain"}>
      <CheckoutTop test={test} back={back && review ? { href: back, label: t("pay.back", { store: review.store.name }) } : null} />
      <main id="main" className="co-body">
        <div className="co-strip">
          <MachineDraftedNotice className="co-draft" />
          {!online ? <CoNotice tone="warning" role="status">{t("checkout.offline")}</CoNotice> : null}
        </div>
        {body}
      </main>
      <CheckoutFoot />
    </div>
  );
}
