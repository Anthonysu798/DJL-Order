// The end of the order: the bill, what stands in the way (a minimum, a sold-out dish, a pause), and the step to checkout.
// Nothing is charged here. The button carries the quoted total and is live only for the price on screen.
"use client";
import type { CartView } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Icon } from "@maple/ui";
import { StillChoosing } from "../group-host/index.ts";
import { BagBill } from "./BagBill.tsx";
import { isFinal, type CartProblem } from "./cartErrors.ts";
import type { Bag } from "./useBag.ts";

/** How far the order is toward the restaurant's minimum, for the bar only: no amount is worked out or shown from it. */
export const minimumShare = (subtotalCents: number, minCents: number): number => (minCents > 0 ? Math.min(1, Math.max(0, subtotalCents / minCents)) : 1);

function Problem({ problem, cart, canRetry, onRetry }: { readonly problem: CartProblem; readonly cart: CartView; readonly canRetry: boolean; readonly onRetry: () => void }) {
  const t = useT();
  const locale = useLocale();
  if (problem.minCents !== null) {
    return (
      <div className="bag-min" role="alert">
        <p>{t(problem.key, { amount: formatCents(problem.minCents, locale) })}</p>
        <div className="bag-minbar" aria-hidden="true"><i style={{ transform: `scaleX(${minimumShare(cart.subtotal_cents, problem.minCents)})` }} /></div>
      </div>
    );
  }
  return (
    <div className="alert bag-alert" role="alert">
      <Icon icon={AlertCircleIcon} className="i" />
      <div>
        <p>{t(problem.key)}</p>
        {canRetry ? <button type="button" className="bag-txt" onClick={onRetry}>{t("common.actions.retry")}</button> : null}
      </div>
    </div>
  );
}

/** Shown in place of the choices when this order is already at checkout in another tab. */
export function AtCheckout({ onStartOver }: { readonly onStartOver: () => void }) {
  const t = useT();
  return (
    <div className="bag-note" role="status">
      <p>{t("shop.cart.inCheckout")}</p>
      <button type="button" className="btn w wb-sm press" onClick={onStartOver}>{t("shop.cart.startNew")}</button>
    </div>
  );
}

export function BagPay({ bag, cart }: { readonly bag: Bag; readonly cart: CartView }) {
  const t = useT();
  const locale = useLocale();
  const { flow, group } = bag;
  const { quote, problem, busy } = flow;
  const blocked = cart.status === "LOCKED" || cart.lines.some((l) => !l.available);
  const pricing = !quote && !blocked && !problem;
  const waiting = !blocked && (pricing || (busy !== null && !problem)); // black, not grey: it is about to be live again
  return (
    <>
      <BagBill cart={cart} quote={quote} pricing={pricing} />
      <div className="bag-still"><StillChoosing group={group.group} /></div>
      {flow.repriced && quote ? <p className="bag-note" role="status">{t("shop.cart.repriced")}</p> : null}
      {problem ? <Problem problem={problem} cart={cart} canRetry={!quote && !isFinal(problem)} onRetry={() => void flow.reload()} /> : null}
      <button type="button" className={waiting ? "btn k lg press bag-go wait" : "btn k lg press bag-go"} disabled={!quote || blocked || busy !== null} aria-busy={busy === "checkout" || undefined} onClick={() => void flow.checkout()}>
        {busy === "checkout" ? <span className="wb-spin" aria-hidden="true" /> : null}
        {quote ? t("shop.cart.checkoutTotal", { total: formatCents(quote.total_cents, locale) }) : t("shop.cart.checkout")}
      </button>
      <p className="fine">{t("shop.cart.nothingYet")}</p>
    </>
  );
}
