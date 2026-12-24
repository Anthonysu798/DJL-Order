// Stripe's Payment Element for a SetupIntent on our own account (no stripeAccount): cards only, no wallets, because only
// a card can be copied to a restaurant's account. Docs: https://docs.stripe.com/payments/save-and-reuse
"use client";
import type { StartCardSetupResult } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, Notice } from "@maple/ui";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useState, type FormEvent, type ReactNode } from "react";
import { elementsAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";

interface Props {
  readonly setup: StartCardSetupResult;
  readonly describedBy: string;
  readonly onAccepted: (setupId: string) => Promise<void>;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}

export function StripeCardForm(props: Props) {
  const t = useT();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  const [stripe] = useState<Promise<Stripe | null> | null>(() => (props.setup.publishable_key
    ? loadStripe(props.setup.publishable_key, { locale: stripeLocale(locale) }).catch(() => { setFailed(true); return null; }) : null));
  const [appearance] = useState(() => elementsAppearance(readThemeTokens()));
  if (!stripe || failed) return <LoadFailed onCancel={props.onCancel} />;
  return <Elements stripe={stripe} options={{ clientSecret: props.setup.client_secret, appearance, loader: "auto" }}><Form {...props} /></Elements>;
}

/** Nothing to type into, so the only way on is back. */
function LoadFailed({ onCancel }: { readonly onCancel: () => void }) {
  const t = useT();
  return <><Notice tone="danger" role="alert">{t("cards.loadFailed")}</Notice><Button shape="key" className="mt-4" onClick={onCancel}>{t("cards.cancel")}</Button></>;
}

function Form({ setup, describedBy, onAccepted, onCancel, children }: Props) {
  const t = useT();
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"refused" | "failed" | "loadFailed" | null>(null);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await stripe.confirmSetup({ elements, redirect: "if_required", confirmParams: { return_url: window.location.href } });
      if (!error) { await onAccepted(setup.setup_id); return; }
      if (error.type !== "validation_error") setProblem(error.type === "card_error" ? "refused" : "failed"); // Stripe marks the field itself
    } catch {
      setProblem("failed");
    }
    setBusy(false);
  };
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
      <PaymentElement options={{ wallets: { applePay: "never", googlePay: "never", link: "never" }, terms: { card: "never" } }} onReady={() => setReady(true)} onLoadError={() => setProblem("loadFailed")} />
      {children}
      {problem ? <p role="alert" className="m-fault">{t(`cards.${problem}`)}</p> : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" variant="primary" shape="key" size="lg" busy={busy} disabled={!ready} aria-describedby={describedBy}>{t("cards.save")}</Button>
        <Button variant="ghost" shape="key" size="lg" disabled={busy} onClick={onCancel}>{t("cards.cancel")}</Button>
      </div>
    </form>
  );
}
