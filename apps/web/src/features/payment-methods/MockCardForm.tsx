// Dev/test only (PAYMENTS_ADAPTER=mock): three labelled test cards instead of Stripe's form. No card fields, no real money.
"use client";
import type { MockCardAction, StartCardSetupResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, RadioRows } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { cardsApi } from "./cardsApi.ts";

type Kind = MockCardAction["card"];
const KINDS: readonly Kind[] = ["works", "declines", "bank_check"];
interface Props { readonly setup: StartCardSetupResult; readonly describedBy: string; readonly onAccepted: (setupId: string) => Promise<void>; readonly onCancel: () => void; readonly children: ReactNode }

export function MockCardForm({ setup, describedBy, onAccepted, onCancel, children }: Props) {
  const t = useT();
  const [card, setCard] = useState<Kind>("works");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    await cardsApi.mockCard({ client_secret: setup.client_secret, card }).catch(() => undefined); // already typed: the server decides
    await onAccepted(setup.setup_id);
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
