// Stripe's Payment Element on our own account (no stripeAccount): cards only, no wallets, because only a card can be copied to
// a restaurant's account. It makes a one-time token; our server confirms it, so the browser never holds a secret to try cards
// with. Docs: https://docs.stripe.com/payments/finalize-payments-on-the-server?type=setup
"use client";
import { useLocale, useT } from "@maple/i18n";
import { Button, Notice } from "@maple/ui";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useState, type FormEvent } from "react";
import { elementsAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";
import type { CardFormProps, CardRefusal } from "./cardsApi.ts";

interface Props extends CardFormProps { readonly publishableKey: string | null }

export function StripeCardForm(props: Props) {
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  const [stripe] = useState<Promise<Stripe | null> | null>(() => (props.publishableKey
    ? loadStripe(props.publishableKey, { locale: stripeLocale(locale) }).catch(() => { setFailed(true); return null; }) : null));
  const [appearance] = useState(() => elementsAppearance(readThemeTokens()));
  if (!stripe || failed) return <LoadFailed onCancel={props.onCancel} />;
  return <Elements stripe={stripe} options={{ mode: "setup", currency: "cad", setupFutureUsage: "on_session", allowedPaymentMethodTypes: ["card"], appearance, loader: "auto" }}><Form {...props} /></Elements>;
}

/** Nothing to type into, so the only way on is back. */
function LoadFailed({ onCancel }: { readonly onCancel: () => void }) {
  const t = useT();
  return <><Notice tone="danger" role="alert">{t("cards.loadFailed")}</Notice><Button shape="key" className="mt-4" onClick={onCancel}>{t("cards.cancel")}</Button></>;
}

function Form({ describedBy, onToken, onCancel, children }: CardFormProps) {
  const t = useT();
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CardRefusal | "failed" | "loadFailed" | null>(null);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { error: unfinished } = await elements.submit(); // Stripe marks the field itself
      if (!unfinished) {
        const { error, confirmationToken } = await stripe.createConfirmationToken({ elements });
        setProblem(error ? (error.type === "card_error" ? "refused" : "failed") : await onToken(confirmationToken.id));
      }
    } catch {
      setProblem("failed");
    }
    setBusy(false);
  };
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
      <PaymentElement options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never", link: "never" }, terms: { card: "never" } }} onReady={() => setReady(true)} onLoadError={() => setProblem("loadFailed")} />
      {children}
      {problem ? <p role="alert" className="m-fault">{t(`cards.${problem}`)}</p> : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" variant="primary" shape="key" size="lg" busy={busy} disabled={!ready} aria-describedby={describedBy}>{t("cards.save")}</Button>
        <Button variant="ghost" shape="key" size="lg" disabled={busy} onClick={onCancel}>{t("cards.cancel")}</Button>
      </div>
    </form>
  );
}
