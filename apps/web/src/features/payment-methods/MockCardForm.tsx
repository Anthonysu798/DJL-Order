// Dev/test only (PAYMENTS_ADAPTER=mock): three labelled test cards instead of Stripe's form. No card fields, no real money.
"use client";
import type { MockCardAction, StartCardSetupResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ChoiceChips } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { cardsApi } from "./cardsApi.ts";

type Kind = MockCardAction["card"];
const KINDS: readonly Kind[] = ["works", "declines", "bank_check"];
interface Props { readonly setup: StartCardSetupResult; readonly describedBy: string; readonly onAccepted: (setupId: string) => Promise<void>; readonly children: ReactNode }

export function MockCardForm({ setup, describedBy, onAccepted, children }: Props) {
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
    <div className="flex flex-col gap-4">
      <ChoiceChips label={t("cards.test.title")} value={card} onChange={setCard} choices={KINDS.map((k) => ({ value: k, label: t(`cards.test.${k}`) }))} />
      <p className="text-sm text-ink-subtle">{t("cards.test.body")}</p>
      {children}
      <Button variant="primary" size="lg" busy={busy} aria-describedby={describedBy} className="w-full sm:w-fit" onClick={() => void save()}>{t("cards.save")}</Button>
    </div>
  );
}
