// Stripe Checkout Sessions with ui_mode "elements" on the connected account (04 §4, direct charge): Express Checkout
// Element (Apple Pay / Google Pay / Link, only when eligible) above the Payment Element; confirm through the
// session's own actions. Docs: https://docs.stripe.com/payments/quickstart (CheckoutElementsProvider,
// useCheckoutElements, checkout.confirm). Loaded lazily so the summary renders first (UX-006-4).
"use client";
import type { PayCheckoutResponse } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { Button, Notice, Skeleton } from "@maple/ui";
import { CheckoutElementsProvider, ExpressCheckoutElement, PaymentElement, useCheckoutElements } from "@stripe/react-stripe-js/checkout";
import { loadStripe, type Stripe, type StripeExpressCheckoutElementConfirmEvent } from "@stripe/stripe-js";
import { useState, type ReactNode } from "react";
import { confirmArgs } from "./confirmArgs.ts";
import { elementsAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";

interface Props {
  readonly pay: PayCheckoutResponse;
  readonly payLabel: string;
  readonly total: ReactNode;
  readonly onAuthorized: () => void;
  readonly onDeclined: (text: string) => void;
  /** confirm() broke off without an answer: the payment may or may not exist. */
  readonly onUncertain: () => void;
}

export function StripePayment({ pay, payLabel, total, onAuthorized, onDeclined, onUncertain }: Props) {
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
  if (!stripe || failed) return <Notice tone="danger" role="alert">{t("checkout.card.loadFailed")}</Notice>;
  return (
    <CheckoutElementsProvider stripe={stripe} options={{ clientSecret: pay.client_secret, elementsOptions: { appearance, loader: "auto" } }}>
      <CardForm payLabel={payLabel} total={total} onAuthorized={onAuthorized} onDeclined={onDeclined} onUncertain={onUncertain} />
    </CheckoutElementsProvider>
  );
}

function CardForm({ payLabel, total, onAuthorized, onDeclined, onUncertain }: Omit<Props, "pay">) {
  const t = useT();
  const state = useCheckoutElements();
  const [busy, setBusy] = useState(false);
  const [hasExpress, setHasExpress] = useState(false);
  if (state.type === "loading") {
    return <div className="flex flex-col gap-3" aria-busy><span className="sr-only">{t("checkout.card.loading")}</span><Skeleton className="h-12" /><Skeleton className="h-40" /></div>;
  }
  if (state.type === "error") return <Notice tone="danger" role="alert">{t("checkout.card.loadFailed")}</Notice>;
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

  return (
    <div className="flex flex-col gap-4">
      <ExpressCheckoutElement onReady={(e) => setHasExpress(e.availablePaymentMethods !== undefined)} onConfirm={(e) => void confirm(e)} />
      {hasExpress ? (
        <p className="flex items-center gap-3 text-sm text-ink-subtle"><span aria-hidden className="h-px flex-1 bg-line" />{t("checkout.card.or")}<span aria-hidden className="h-px flex-1 bg-line" /></p>
      ) : null}
      <PaymentElement options={{ layout: "tabs" }} />
      {total}
      <Button variant="primary" size="lg" shape="key" className="w-full" busy={busy} onClick={() => void confirm()}>{payLabel}</Button>
    </div>
  );
}
