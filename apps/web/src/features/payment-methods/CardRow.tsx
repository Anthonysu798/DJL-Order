// One saved card: its brand, number and expiry, whether it may pay from a chat, and removing it (asked once, because it is final).
"use client";
import type { SavedCard, SavedCards } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, CardMark, ConfirmDialog, SwitchRow } from "@maple/ui";
import { useState } from "react";
import { cardsApi } from "./cardsApi.ts";

type Said = "removed" | "allowed" | "stopped";
interface Props {
  readonly card: SavedCard;
  readonly chat: boolean;
  /** Id of the sentence about the limits, written once under the list. */
  readonly limits: string;
  /** What just happened to this card, or nothing. */
  readonly said: string;
  readonly onChange: (next: SavedCards, note: Said, cardId?: string) => void;
  readonly onFail: (e: unknown) => void;
  readonly onAgain: () => void;
}

export function CardRow({ card, chat, limits, said, onChange, onFail, onAgain }: Props) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const name = t("cards.label", { brand: t(`cards.brand.${card.brand}`), last4: card.last4 });
  const run = async (work: () => Promise<SavedCards>, note: Said) => {
    setBusy(true);
    try {
      const next = await work();
      if (note === "removed") onChange(next, note);
      else onChange(next, note, card.card_id);
    } catch (e) {
      onFail(e);
    } finally {
      setAsking(false);
      setBusy(false);
    }
  };
  const date = `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`;
  const expired = card.state === "EXPIRED";
  return (
    <li className="grid grid-cols-[48px_minmax(0,1fr)] gap-x-4 py-5">
      <CardMark brand={card.brand} className="mt-1.5" />
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-tnum text-[15px] leading-[22px] font-medium text-ink">{name}</p>
            <p className={`m-tnum text-sm ${expired ? "text-danger" : "text-ink-subtle"}`}>{t(expired ? "cards.expired" : "cards.expires", { date })}</p>
          </div>
          <Button variant="ghost" shape="key" flush="end" className="shrink-0" disabled={busy} aria-label={t("cards.removeOne", { card: name })} onClick={() => setAsking(true)}>{t("cards.remove")}</Button>
        </div>
        {expired ? <p className="mt-2 text-sm text-ink-muted">{t("cards.expiredBody")}</p> : null}
        {!expired && (chat || card.chat_allowed) ? (
          <SwitchRow className="mt-2" label={t("cards.allow")} name={t("cards.allowFor", { card: name })} describedBy={limits} checked={card.chat_allowed} disabled={busy}
            onChange={(allowed) => void run(() => cardsApi.setChat(card.card_id, { allowed, locale }), allowed ? "allowed" : "stopped")} />
        ) : null}
        <p role="status" className={said ? "text-sm text-ink-muted" : "sr-only"}>{said}</p>
        {card.state === "CHECK_DUE" && chat ? (
          <div className="mt-3">
            <p className="text-sm text-ink-muted">{t("cards.checkDueBody")}</p>
            <Button shape="key" className="mt-3 py-2 whitespace-normal" onClick={onAgain}>{t("cards.addAgain")}</Button>
          </div>
        ) : null}
      </div>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("cards.removeTitle", { card: name })} body={t("cards.removeBody")} keepLabel={t("cards.keep")}
        actionLabel={t("cards.remove")} busy={busy} onAction={() => void run(() => cardsApi.remove(card.card_id), "removed")} />
    </li>
  );
}
