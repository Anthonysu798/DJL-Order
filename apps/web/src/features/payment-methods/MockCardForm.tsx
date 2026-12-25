// Dev/test only (PAYMENTS_ADAPTER=mock): three labelled test cards instead of Stripe's form. No card fields, no real money.
"use client";
import { useT } from "@maple/i18n";
import { RadioRows } from "@maple/ui";
import { useState } from "react";
import type { CardFormProps } from "./cardsApi.ts";

const KINDS = ["works", "declines", "bank_check"] as const; // ctoken_mock_<kind>, adapters/payments/mock
type Kind = (typeof KINDS)[number];

/** `onBusy` tells the dialog around the form that a card is on its way, so it does not close under it. */
export function MockCardForm({ describedBy, onToken, onCancel, onBusy, children }: CardFormProps & { readonly onBusy?: (busy: boolean) => void }) {
  const t = useT();
  const [card, setCard] = useState<Kind>("works");
  const [busy, setBusy] = useState(false);
  const mark = (next: boolean) => { setBusy(next); onBusy?.(next); };
  const save = async () => {
    mark(true);
    await onToken(`ctoken_mock_${card}`);
    mark(false);
  };
  return (
    <div className="pm-form">
      <div className="pm-pp">
        <RadioRows label={t("cards.test.title")} value={card} onChange={setCard} rows={KINDS.map((k) => ({ value: k, label: t(`cards.test.${k}`) }))} />
        <p className="pm-proto">{t("cards.test.body")}</p>
      </div>
      {children}
      <div className="wb-dlg-f">
        <button type="button" className="btn w d press" disabled={busy} onClick={onCancel}>{t("cards.cancel")}</button>
        <button type="button" className="btn k d press" disabled={busy} aria-busy={busy || undefined} aria-describedby={describedBy} onClick={() => void save()}>
          {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("cards.save")}
        </button>
      </div>
    </div>
  );
}
