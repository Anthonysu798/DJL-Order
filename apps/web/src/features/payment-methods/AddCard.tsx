// Adding a card (04 §9): Stripe's own form takes the number and gives us a one-time token; our server has the bank check it. "Allow payment from chat" is a separate box, never ticked beforehand (Law 25, CASL practice).
"use client";
import type { CardForm, SavedCards } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, CheckRow, Skeleton } from "@maple/ui";
import { useEffect, useId, useRef, useState } from "react";
import { cardsApi, refusalOf } from "./cardsApi.ts";
import { MockCardForm } from "./MockCardForm.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { StripeCardForm } from "./StripeCardForm.tsx";

interface Props { readonly onSaved: (next: SavedCards) => void; readonly onFail: (e: unknown) => void; readonly onCancel: () => void }

export function AddCard({ onSaved, onFail, onCancel }: Props) {
  const t = useT();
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

  const parts = { describedBy: terms, onToken: save, onCancel };
  const consent = (
    <div className="border-t border-line pt-3">
      <CheckRow label={t("cards.allow")} hint={t("cards.allowHint")} checked={allow} onChange={setAllow} />
      <p id={terms} className="mt-3 max-w-[60ch] text-sm text-ink-subtle">{t("cards.terms")}</p>
    </div>
  );

  return (
    <section aria-label={t("cards.add")} className="max-w-[460px] pt-4">
      <PageTitle focus>{t("cards.add")}</PageTitle>
      <div className="mt-8">
        {!form ? <Loading onCancel={onCancel} />
          : form.provider === "mock" ? <MockCardForm {...parts}>{consent}</MockCardForm>
          : <StripeCardForm publishableKey={form.publishable_key} {...parts}>{consent}</StripeCardForm>}
      </div>
    </section>
  );
}

/** The shape of the fields that are coming, and a way back if they don't. */
function Loading({ onCancel }: { readonly onCancel: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-4">
      <span role="status" className="sr-only">{t("cards.loading")}</span>
      <Skeleton className="h-[74px]" /><Skeleton className="h-[74px]" />
      <Button variant="ghost" shape="key" flush="start" className="w-fit" onClick={onCancel}>{t("cards.cancel")}</Button>
    </div>
  );
}
