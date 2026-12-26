// Adding a card (04 §9), in a dialog over the list: Stripe's own form takes the number and gives us a one-time token; our
// server has the bank check it. "Allow payment from chat" is a separate box, never ticked beforehand (Law 25, CASL
// practice). The form is asked for when the dialog opens and thrown away when it closes, as before.
"use client";
import type { CardForm, SavedCards } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { KitDialog } from "../shop-kit/index.ts";
import { cardsApi, refusalOf } from "./cardsApi.ts";
import { MockCardForm } from "./MockCardForm.tsx";
import { StripeCardForm } from "./StripeCardForm.tsx";

interface Props { readonly onSaved: (next: SavedCards) => void; readonly onFail: (e: unknown) => void; readonly onCancel: () => void }

export function AddCard({ open, ...rest }: Props & { readonly open: boolean }) {
  const t = useT();
  // While a card is on its way to the bank the dialog stays: closing it would not stop the card from being saved.
  const [busy, setBusy] = useState(false);
  return (
    <KitDialog open={open} onOpenChange={(next) => { if (!next) rest.onCancel(); }} title={t("cards.add")} description={t("wallet.addLead")} closeLabel={t("common.actions.close")} busy={busy} wide>
      <AddCardForm {...rest} onBusy={setBusy} />
    </KitDialog>
  );
}

function AddCardForm({ onSaved, onFail, onCancel, onBusy }: Props & { readonly onBusy: (busy: boolean) => void }) {
  const locale = useLocale();
  const terms = useId();
  const [form, setForm] = useState<CardForm | null>(null);
  const [allow, setAllow] = useState(false);
  const failed = useRef(onFail);
  useEffect(() => { failed.current = onFail; }, [onFail]);
  useEffect(() => {
    let live = true;
    cardsApi.form().then((f) => { if (live) setForm(f); }, (e: unknown) => { if (live) failed.current(e); });
    return () => { live = false; };
  }, []);
  useEffect(() => () => onBusy(false), [onBusy]);

  /** Null when the form is done: saved, or stopped with a message on the page behind it. */
  const save = async (cardToken: string) => {
    try {
      onSaved(await cardsApi.save({ card_token: cardToken, allow_chat: allow, locale }));
    } catch (e) {
      const refusal = refusalOf(e);
      if (refusal) return refusal;
      onFail(e);
    }
    return null;
  };

  const parts = { describedBy: terms, onToken: save, onCancel, onBusy };
  const consent = <Consent terms={terms} allow={allow} onAllow={setAllow} />;
  if (!form) return <Loading onCancel={onCancel} />;
  return form.provider === "mock" ? <MockCardForm {...parts}>{consent}</MockCardForm> : <StripeCardForm publishableKey={form.publishable_key} {...parts}>{consent}</StripeCardForm>;
}

/** The box that lets this card pay from a chat (off until ticked), and what saving a card means. */
function Consent({ terms, allow, onAllow }: { readonly terms: string; readonly allow: boolean; readonly onAllow: (allow: boolean) => void }) {
  const t = useT();
  const label = useId();
  const hint = useId();
  return (
    <div className="pm-consent">
      <button type="button" className="ck" role="checkbox" aria-checked={allow} aria-labelledby={label} aria-describedby={hint} onClick={() => onAllow(!allow)}>
        <span className="bx"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" /></svg></span>
        <span><b id={label}>{t("cards.allow")}</b><small id={hint}>{t("cards.allowHint")}</small></span>
      </button>
      <p id={terms} className="fine">{t("cards.terms")}</p>
    </div>
  );
}

/** The shape of the fields that are coming, and a way back if they don't. */
function Loading({ onCancel }: { readonly onCancel: () => void }) {
  const t = useT();
  return (
    <div className="pm-form">
      <span role="status" className="cx-sr">{t("cards.loading")}</span>
      <div className="pm-pp pm-wait" aria-hidden="true"><span className="sk" /><span className="sk" /></div>
      <div className="wb-dlg-f"><button type="button" className="btn w d press" onClick={onCancel}>{t("cards.cancel")}</button></div>
    </div>
  );
}
