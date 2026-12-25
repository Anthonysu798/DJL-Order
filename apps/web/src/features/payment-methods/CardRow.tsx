// One saved card: its network's mark, the last four digits and the expiry (never more of the number: the API gives no
// more), whether it may pay from a chat, and removing it (asked once, because it is final).
"use client";
import type { SavedCard, SavedCards } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { CardMark } from "@maple/ui";
import { useState } from "react";
import { KitDialog, KitSwitch } from "../shop-kit/index.ts";
import { cardsApi } from "./cardsApi.ts";

type Said = "removed" | "allowed" | "stopped";
interface Props {
  readonly card: SavedCard;
  readonly chat: boolean;
  /** Id of the sentence about the limits, written once under the list. */
  readonly limits: string;
  readonly onChange: (next: SavedCards, note: Said) => void;
  readonly onFail: (e: unknown) => void;
  readonly onAgain: () => void;
}

export function CardRow({ card, chat, limits, onChange, onFail, onAgain }: Props) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const name = t("cards.label", { brand: t(`cards.brand.${card.brand}`), last4: card.last4 });
  const run = async (work: () => Promise<SavedCards>, note: Said) => {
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
  const date = `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`;
  const expired = card.state === "EXPIRED";
  const canSwitch = !expired && (chat || card.chat_allowed);
  const checkDue = card.state === "CHECK_DUE" && chat;
  return (
    <li className="pm-card">
      <div className="wb-row">
        <span className="pm-brand" data-brand={card.brand}><CardMark brand={card.brand} className="h-10 w-[60px] rounded-none border-0 bg-transparent" /></span>
        <div className="wb-tx">
          <b>{name}</b>
          <span className={expired ? "pm-bad" : undefined}>{t(expired ? "cards.expired" : "cards.expires", { date })}</span>
        </div>
        <div className="wb-acts">
          <button type="button" className="btn wb-ghost press wb-sm wb-red" disabled={busy} aria-label={t("cards.removeOne", { card: name })} onClick={() => setAsking(true)}>{t("cards.remove")}</button>
        </div>
      </div>
      {expired || canSwitch || checkDue ? (
        <div className="pm-more">
          {expired ? <p>{t("cards.expiredBody")}</p> : null}
          {canSwitch ? (
            <div className="swr">
              <span>{t("cards.allow")}</span>
              <KitSwitch checked={card.chat_allowed} disabled={busy} label={t("cards.allowFor", { card: name })} aria-describedby={limits}
                onChange={(allowed) => void run(() => cardsApi.setChat(card.card_id, { allowed, locale }), allowed ? "allowed" : "stopped")} />
            </div>
          ) : null}
          {checkDue ? (
            <>
              <p>{t("cards.checkDueBody")}</p>
              <button type="button" className="btn w d press wb-sm" onClick={onAgain}>{t("cards.addAgain")}</button>
            </>
          ) : null}
        </div>
      ) : null}
      <KitDialog confirm open={asking} onOpenChange={setAsking} title={t("cards.removeTitle", { card: name })} description={t("cards.removeBody")} closeLabel={t("common.actions.close")} busy={busy}
        footer={(
          <>
            <button type="button" className="btn w d press" disabled={busy} onClick={() => setAsking(false)}>{t("cards.keep")}</button>
            <button type="button" className="btn wb-danger press" disabled={busy} aria-busy={busy || undefined} onClick={() => void run(() => cardsApi.remove(card.card_id), "removed")}>
              {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("cards.remove")}
            </button>
          </>
        )} />
    </li>
  );
}
