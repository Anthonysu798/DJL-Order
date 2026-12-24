// One saved card: its name and expiry, whether it may pay from a chat, and removing it (asked once, because it is final).
"use client";
import type { SavedCard, SavedCards } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, Sheet, StatusChip } from "@maple/ui";
import { useId, useState } from "react";
import { cardsApi } from "./cardsApi.ts";

interface Props {
  readonly card: SavedCard;
  readonly chat: boolean;
  readonly onChange: (next: SavedCards, note: "removed" | "allowed" | "stopped") => void;
  readonly onFail: (e: unknown) => void;
  readonly onAgain: () => void;
}

export function CardRow({ card, chat, onChange, onFail, onAgain }: Props) {
  const t = useT();
  const locale = useLocale();
  const hint = useId();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const name = t("cards.label", { brand: t(`cards.brand.${card.brand}`), last4: card.last4 });
  const run = async (work: () => Promise<SavedCards>, note: "removed" | "allowed" | "stopped") => {
    setBusy(true);
    try {
      onChange(await work(), note);
    } catch (e) {
      onFail(e);
    } finally {
      setAsking(false);
      setBusy(false);
    }
  };
  const expiry = `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`;
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-tnum text-[17px] leading-6 font-medium text-ink">{name}</p>
          <p className="m-tnum mt-0.5 text-sm text-ink-subtle">{t("cards.expires", { date: expiry })}</p>
        </div>
        <Button variant="ghost" flush="end" className="-mt-2 shrink-0" disabled={busy} aria-label={t("cards.removeOne", { card: name })} onClick={() => setAsking(true)}>{t("cards.remove")}</Button>
      </div>
      {card.state === "EXPIRED" ? <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted"><StatusChip tone="danger">{t("cards.expired")}</StatusChip>{t("cards.expiredBody")}</p> : (
        <>
          {chat || card.chat_allowed ? (
            <div className="mt-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink">
                <input type="checkbox" checked={card.chat_allowed} disabled={busy} aria-label={t("cards.allowFor", { card: name })} aria-describedby={hint} className="size-[18px] shrink-0 accent-[var(--m-accent)]"
                  onChange={(e) => { const allowed = e.target.checked; void run(() => cardsApi.setChat(card.card_id, { allowed, locale }), allowed ? "allowed" : "stopped"); }} />
                {t("cards.allow")}
              </label>
              <p id={hint} className="text-sm text-ink-subtle">{t("cards.allowHint")}</p>
            </div>
          ) : null}
          {card.state === "CHECK_DUE" && chat ? (
            <div className="mt-3 flex flex-col items-start gap-2">
              <p className="text-sm text-ink-muted">{t("cards.checkDueBody")}</p>
              <Button size="sm" className="min-h-11" onClick={onAgain}>{t("cards.addAgain")}</Button>
            </div>
          ) : null}
        </>
      )}
      <Sheet open={asking} onOpenChange={(o) => { if (!busy) setAsking(o); }} side="center" tone="danger" title={t("cards.removeTitle", { card: name })} closeLabel={t("common.actions.close")}
        footer={<>
          <Button disabled={busy} onClick={() => setAsking(false)}>{t("cards.keep")}</Button>
          <Button variant="danger" busy={busy} onClick={() => void run(() => cardsApi.remove(card.card_id), "removed")}>{t("cards.remove")}</Button>
        </>}>
        <p className="text-[15px] text-ink-muted">{t("cards.removeBody")}</p>
      </Sheet>
    </li>
  );
}
