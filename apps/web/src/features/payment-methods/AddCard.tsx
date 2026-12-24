// Adding a card (04 §9): the server opens a one-time setup, Stripe's own form takes the number, and our server reads the
// result from Stripe. "Allow payment from chat" is a separate box, never ticked beforehand (Law 25, CASL practice).
"use client";
import type { SavedCards, StartCardSetupResult } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, Skeleton } from "@maple/ui";
import { useEffect, useId, useRef, useState } from "react";
import { cardsApi } from "./cardsApi.ts";
import { MockCardForm } from "./MockCardForm.tsx";
import { StripeCardForm } from "./StripeCardForm.tsx";

interface Props { readonly onSaved: (next: SavedCards) => void; readonly onFail: (e: unknown) => void; readonly onCancel: () => void }

export function AddCard({ onSaved, onFail, onCancel }: Props) {
  const t = useT();
  const locale = useLocale();
  const terms = useId();
  const [setup, setSetup] = useState<StartCardSetupResult | null>(null);
  const [allow, setAllow] = useState(false);
  const failed = useRef(onFail);
  useEffect(() => { failed.current = onFail; }, [onFail]);
  useEffect(() => {
    let live = true;
    cardsApi.start().then((s) => { if (live) setSetup(s); }, (e: unknown) => { if (live) failed.current(e); });
    return () => { live = false; };
  }, []);

  const accepted = async (setupId: string) => {
    try {
      onSaved(await cardsApi.finish({ setup_id: setupId, allow_chat: allow, locale }));
    } catch (e) {
      onFail(e);
    }
  };

  const form = !setup ? <div aria-busy><span className="sr-only">{t("cards.loading")}</span><Skeleton className="h-40" /></div>
    : setup.provider === "mock" ? <MockCardForm setup={setup} describedBy={terms} onAccepted={accepted}>{consent()}</MockCardForm>
    : <StripeCardForm setup={setup} describedBy={terms} onAccepted={accepted}>{consent()}</StripeCardForm>;

  function consent() {
    return (
      <div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink">
          <input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} aria-describedby={`${terms}-hint`} className="size-[18px] shrink-0 accent-[var(--m-accent)]" />
          {t("cards.allow")}
        </label>
        <p id={`${terms}-hint`} className="text-sm text-ink-subtle">{t("cards.allowHint")}</p>
        <p id={terms} className="mt-4 text-sm text-ink-subtle">{t("cards.terms")}</p>
      </div>
    );
  }

  return (
    <section aria-label={t("cards.add")} className="flex flex-col gap-4">
      <h2 className="font-display text-[19px] leading-6 font-medium text-ink">{t("cards.add")}</h2>
      {form}
      <Button variant="ghost" flush="start" className="w-fit" onClick={onCancel}>{t("cards.cancel")}</Button>
    </section>
  );
}
