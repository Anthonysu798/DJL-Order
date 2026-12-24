// Dev/test only (PAYMENTS_ADAPTER=mock): three labelled test cards instead of Stripe's form. No card fields, no real money.
"use client";
import { useT } from "@maple/i18n";
import { Button, RadioRows } from "@maple/ui";
import { useState } from "react";
import type { CardFormProps } from "./cardsApi.ts";

const KINDS = ["works", "declines", "bank_check"] as const; // ctoken_mock_<kind>, adapters/payments/mock
type Kind = (typeof KINDS)[number];

export function MockCardForm({ describedBy, onToken, onCancel, children }: CardFormProps) {
  const t = useT();
  const [card, setCard] = useState<Kind>("works");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    await onToken(`ctoken_mock_${card}`);
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-6">
      <div>
        <RadioRows label={t("cards.test.title")} value={card} onChange={setCard} rows={KINDS.map((k) => ({ value: k, label: t(`cards.test.${k}`) }))} />
        <p className="mt-2 text-sm text-ink-subtle">{t("cards.test.body")}</p>
      </div>
      {children}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="primary" shape="key" size="lg" busy={busy} aria-describedby={describedBy} onClick={() => void save()}>{t("cards.save")}</Button>
        <Button variant="ghost" shape="key" size="lg" disabled={busy} onClick={onCancel}>{t("cards.cancel")}</Button>
      </div>
    </div>
  );
}
