// /account/payment-methods, inside the account settings frame: the saved cards, and a dialog to add one. These cards pay
// from a chat only (they are not used at checkout on the website, and none is a "default"), so the page says exactly
// that. Whether a card may pay from a chat is its own switch, off until the person turns it on; every order still needs
// their tap in the chat (06 §5.9b).
"use client";
import type { SavedCards } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, CreditCardIcon, Icon, OfflineIcon, PlusSignIcon, SquareLock02Icon, toast } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { accountApi } from "../account/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { AddCard } from "./AddCard.tsx";
import { CardRow } from "./CardRow.tsx";
import { problemOf, type CardProblem } from "./cardsApi.ts";
import "./styles/payment.css";

type Note = "added" | "removed" | "allowed" | "stopped";

export function PaymentMethodsPage({ first }: { readonly first: SavedCards }) {
  const t = useT();
  const router = useRouter();
  const online = useOnline();
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState(first);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<CardProblem | null>(null);
  const chat = view.chat_payment_available;

  // A dialog gives the focus back to the button that opened it. When that button is gone (the card was removed, the
  // empty card made way for the list) the focus would be nowhere, so the heading takes it.
  const settle = () => { window.setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) heading.current?.focus(); }, 120); };
  const start = () => { setProblem(null); setAdding(true); };
  const stop = () => { setAdding(false); settle(); };
  const done = (next: SavedCards, said: Note) => { setView(next); setProblem(null); setAdding(false); toast({ tone: "success", title: t(`cards.${said}`) }); settle(); };
  const fail = (e: unknown) => { setProblem(problemOf(e)); setAdding(false); settle(); };
  const again = async () => { await accountApi.signOut().catch(() => undefined); router.refresh(); };

  return (
    <section className="wb-sec" aria-labelledby={title}>
      <div className="wb-sh-r">
        <h2 ref={heading} id={title} tabIndex={-1} className="wb-sh pm-h">{t("wallet.heading")}</h2>
        {chat ? <button type="button" className="btn w d press wb-sm" onClick={start}><Icon icon={PlusSignIcon} className="i s" />{t("cards.add")}</button> : null}
      </div>
      <p className="wb-sl">{t(chat ? "wallet.lead" : "cards.notYet")}</p>
      {online ? null : <p role="status" className="pm-off"><Icon icon={OfflineIcon} className="i" /><span>{t("wallet.offline")}</span></p>}
      {problem ? (
        <div role="alert" className="alert pm-alert">
          <Icon icon={AlertCircleIcon} className="i" />
          <div>
            <span>{t(`cards.${problem}`)}</span>
            {problem === "again" ? <button type="button" className="btn w press wb-sm" onClick={() => void again()}>{t("cards.againAction")}</button> : null}
          </div>
        </div>
      ) : null}
      <CardList view={view} onChange={done} onFail={fail} onAdd={start} />
      <p className="wb-foot"><Icon icon={SquareLock02Icon} className="i s" /><span>{t("wallet.stripeNote")}</span></p>
      <AddCard open={adding} onSaved={(next) => done(next, "added")} onFail={fail} onCancel={stop} />
    </section>
  );
}

interface ListProps {
  readonly view: SavedCards;
  readonly onChange: (next: SavedCards, note: Note) => void;
  readonly onFail: (e: unknown) => void;
  readonly onAdd: () => void;
}

function CardList({ view, onChange, onFail, onAdd }: ListProps) {
  const t = useT();
  const limits = useId();
  const chat = view.chat_payment_available;
  if (view.cards.length === 0) {
    return (
      <div className="wb-card wb-empty">
        <span className="wb-ic" aria-hidden="true"><Icon icon={CreditCardIcon} className="i" /></span>
        <h3>{t("cards.empty")}</h3>
        <p>{t(chat ? "wallet.emptyBody" : "wallet.emptyNotYet")}</p>
        {chat ? <button type="button" className="btn k d press" onClick={onAdd}><Icon icon={PlusSignIcon} className="i s" />{t("cards.add")}</button> : null}
      </div>
    );
  }
  return (
    <>
      <ul role="list" className="wb-card pm-list" aria-label={t("wallet.listLabel")}>
        {view.cards.map((card) => <CardRow key={card.card_id} card={card} chat={chat} limits={limits} onChange={onChange} onFail={onFail} onAgain={onAdd} />)}
      </ul>
      {chat || view.cards.some((c) => c.chat_allowed) ? <p id={limits} className="wb-foot pm-limits"><span>{t("cards.allowHint")}</span></p> : null}
    </>
  );
}
