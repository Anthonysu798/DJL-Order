// Stripe Checkout Sessions with ui_mode "elements" on the connected account (04 §4, direct charge): Express Checkout
// Element (Apple Pay / Google Pay / Link, only when eligible) above the Payment Element; confirm through the
// session's own actions. Docs: https://docs.stripe.com/payments/quickstart (CheckoutElementsProvider,
// useCheckoutElements, checkout.confirm). Loaded lazily so the summary renders first (UX-006-4).
// The form stands in the Payment step; its confirm button is drawn where the page's Pay button was (on the receipt and,
// on a phone, in the bar at the bottom), so the button that pays stays in one place.
"use client";
import type { PayCheckoutResponse } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { CheckoutElementsProvider, ExpressCheckoutElement, PaymentElement, useCheckoutElements } from "@stripe/react-stripe-js/checkout";
import { loadStripe, type Stripe, type StripeExpressCheckoutElementConfirmEvent } from "@stripe/stripe-js";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CoButton, CoNotice } from "./CheckoutControls.tsx";
import { confirmArgs } from "./confirmArgs.ts";
import { elementsAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";

interface Props {
  readonly pay: PayCheckoutResponse;
  readonly payLabel: string;
  /** Where the confirm button is drawn (see PayAction). Before any of them exists, it stands under the form. */
  readonly slots: readonly (HTMLElement | null)[];
  readonly onAuthorized: () => void;
  readonly onDeclined: (text: string) => void;
  /** confirm() broke off without an answer: the payment may or may not exist. */
  readonly onUncertain: () => void;
}

export function StripePayment({ pay, payLabel, slots, onAuthorized, onDeclined, onUncertain }: Props) {
  const t = useT();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  // Created once per pay response; Stripe.js is initialised on the connected account (direct charge).
  const [stripe] = useState<Promise<Stripe | null> | null>(() => {
    if (!pay.publishable_key) return null;
    const options = pay.stripe_account_id ? { stripeAccount: pay.stripe_account_id, locale: stripeLocale(locale) } : { locale: stripeLocale(locale) };
    return loadStripe(pay.publishable_key, options).catch(() => { setFailed(true); return null; });
  });
  const [appearance] = useState(() => elementsAppearance(readThemeTokens()));
  if (!stripe || failed) return <CoNotice tone="danger" role="alert">{t("checkout.card.loadFailed")}</CoNotice>;
  return (
    <CheckoutElementsProvider stripe={stripe} options={{ clientSecret: pay.client_secret, elementsOptions: { appearance, loader: "auto" } }}>
      <CardForm payLabel={payLabel} slots={slots} onAuthorized={onAuthorized} onDeclined={onDeclined} onUncertain={onUncertain} />
    </CheckoutElementsProvider>
  );
}

function CardForm({ payLabel, slots, onAuthorized, onDeclined, onUncertain }: Omit<Props, "pay">) {
  const t = useT();
  const state = useCheckoutElements();
  const [busy, setBusy] = useState(false);
  const [hasExpress, setHasExpress] = useState(false);
  if (state.type === "loading") {
    return <div className="co-paybody" aria-busy><span className="cx-sr">{t("checkout.card.loading")}</span><span className="sk co-sk-f" /><span className="sk co-sk-pay" /></div>;
  }
  if (state.type === "error") return <CoNotice tone="danger" role="alert">{t("checkout.card.loadFailed")}</CoNotice>;
  const { checkout } = state;

  const confirm = async (event?: StripeExpressCheckoutElementConfirmEvent) => {
    setBusy(true);
    try {
      const result = await checkout.confirm(confirmArgs(event));
      if (result.type === "success") { onAuthorized(); return; }
      const key: MessageKey = result.error.code === "paymentFailed" ? "checkout.card.declined" : "checkout.card.failed";
      onDeclined(t(key));
    } catch {
      // Outcome unknown (network dropped mid-confirm): never invite a second payment, go and check (07 UX-006).
      onUncertain();
      return;
    }
    setBusy(false);
  };

  const button = <CoButton className="lg paybtn" busy={busy} onClick={() => void confirm()}>{payLabel}</CoButton>;
  const places = slots.filter((el): el is HTMLElement => el !== null);
  return (
    <div className="co-paybody">
      <ExpressCheckoutElement onReady={(e) => setHasExpress(e.availablePaymentMethods !== undefined)} onConfirm={(e) => void confirm(e)} />
      {hasExpress ? <p className="or">{t("checkout.card.or")}</p> : null}
      <PaymentElement options={{ layout: "tabs" }} />
      {places.length > 0 ? places.map((el, i) => createPortal(button, el, String(i))) : button}
    </div>
  );
}
