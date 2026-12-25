// Stripe's Payment Element on our own account (no stripeAccount): cards only, no wallets, because only a card can be copied to
// a restaurant's account. It makes a one-time token; our server confirms it, so the browser never holds a secret to try cards
// with. Docs: https://docs.stripe.com/payments/finalize-payments-on-the-server?type=setup
"use client";
import { useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, PadlockIcon } from "@maple/ui";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useState, type FormEvent } from "react";
import { elementsAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";
import type { CardFormProps, CardRefusal } from "./cardsApi.ts";

/** `onBusy` tells the dialog around the form that a card is on its way, so it does not close under it. */
interface FormProps extends CardFormProps { readonly onBusy?: (busy: boolean) => void }
interface Props extends FormProps { readonly publishableKey: string | null }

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
  return (
    <div className="pm-form">
      <p role="alert" className="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t("cards.loadFailed")}</span></p>
      <div className="wb-dlg-f"><button type="button" className="btn w d press" onClick={onCancel}>{t("cards.cancel")}</button></div>
    </div>
  );
}

function Form({ describedBy, onToken, onCancel, onBusy, children }: FormProps) {
  const t = useT();
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const mark = (next: boolean) => { setBusy(next); onBusy?.(next); };
  const [problem, setProblem] = useState<CardRefusal | "failed" | "loadFailed" | null>(null);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!stripe || !elements || busy) return;
    mark(true);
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
    mark(false);
  };
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="pm-form">
      <div className="pm-pp">
        <p className="pm-pp-h"><Icon icon={PadlockIcon} className="i s" /><span>{t("wallet.secure")}</span></p>
        <PaymentElement options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never", link: "never" }, terms: { card: "never" } }} onReady={() => setReady(true)} onLoadError={() => setProblem("loadFailed")} />
      </div>
      {problem ? <p role="alert" className="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(`cards.${problem}`)}</span></p> : null}
      {children}
      <div className="wb-dlg-f">
        <button type="button" className="btn w d press" disabled={busy} onClick={onCancel}>{t("cards.cancel")}</button>
        <button type="submit" className="btn k d press" disabled={!ready || busy} aria-busy={busy || undefined} aria-describedby={describedBy}>
          {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("cards.save")}
        </button>
      </div>
    </form>
  );
}
