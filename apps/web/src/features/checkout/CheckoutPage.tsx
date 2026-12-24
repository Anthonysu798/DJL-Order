// /c/[id] — the public checkout page (03 §5, 07 UX-006). No merchant shell; one flat sheet, mobile first.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Notice } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetOrderedCart } from "../cart-memory/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { PLAIN_WIDTH } from "../plain-page/index.ts";
import { rememberOrder } from "./channelMemory.ts";
import { orderHref } from "./orderLink.ts";
import { CheckoutHeader, TestModeBanner } from "./CheckoutChrome.tsx";
import { reviewProblem } from "./checkoutErrors.ts";
import { createActionKeys } from "./checkoutModel.ts";
import { CheckoutReady } from "./CheckoutReady.tsx";
import { CheckoutSkeleton, ProblemState } from "./CheckoutStates.tsx";
import { useCheckoutLoad } from "./useCheckoutLoad.ts";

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
  const blocked = review ? reviewProblem(review.status) : null;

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

  return (
    <div className="m-plain min-h-dvh">
      {review && !review.livemode ? <TestModeBanner /> : null}
      <CheckoutHeader />
      {/* scroll-mt: a focused field is never hidden under the sticky test banner (WCAG 2.4.11). */}
      <main id="main" className={`${PLAIN_WIDTH} [&_:focus]:scroll-mt-28`}>
        {!online ? <Notice tone="offline" className="mt-6">{t("checkout.offline")}</Notice> : null}
        {body}
      </main>
    </div>
  );
}
