// /account/payment-methods: the cards, and the form to add one. Whether a card may pay from a chat is its own switch,
// off until the person turns it on; every order still needs their tap in the chat (06 §5.9b).
"use client";
import type { SavedCards } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AddIcon, Banner, Button, buttonVariants, Panel } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { accountApi } from "../account/index.ts";
import { AddCard } from "./AddCard.tsx";
import { CardRow } from "./CardRow.tsx";
import { problemOf, type CardProblem } from "./cardsApi.ts";

type Note = "added" | "removed" | "allowed" | "stopped";

export function PaymentMethodsPage({ first }: { readonly first: SavedCards }) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState(first);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [problem, setProblem] = useState<CardProblem | null>(null);

  const start = () => { setNote(null); setProblem(null); setAdding(true); };
  const done = (next: SavedCards, said: Note) => { setView(next); setNote(said); setProblem(null); setAdding(false); };
  const fail = (e: unknown) => { setNote(null); setProblem(problemOf(e)); setAdding(false); };
  const again = async () => { await accountApi.signOut().catch(() => undefined); router.refresh(); };

  return (
    <main id="main" className="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-6 px-4 py-8 pb-16 sm:px-6 sm:py-12">
      <div>
        <h1 className="font-display text-[34px] leading-[1.05] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[44px]">{t("cards.title")}</h1>
        <p className="mt-3 text-base text-ink-muted">{t(view.chat_payment_available ? "cards.lead" : "cards.notYet")}</p>
      </div>
      {problem ? (
        <div role="alert"><Banner tone="warning" action={problem === "again" ? <Button size="sm" className="min-h-11" onClick={() => void again()}>{t("cards.againAction")}</Button> : undefined}>
          {t(`cards.${problem}`)}
        </Banner></div>
      ) : null}
      <Panel>
        {view.cards.length === 0 ? (adding ? null : <p className="text-[15px] text-ink-muted">{t("cards.empty")}</p>) : (
          <ul className="-my-4 divide-y divide-line">
            {view.cards.map((card) => (
              <CardRow key={card.card_id} card={card} chat={view.chat_payment_available} onChange={done} onFail={fail} onAgain={start} />
            ))}
          </ul>
        )}
        {adding ? (
          <div className={view.cards.length > 0 ? "mt-8 border-t border-line pt-5" : undefined}>
            <AddCard onSaved={(next) => done(next, "added")} onFail={fail} onCancel={() => setAdding(false)} />
          </div>
        ) : view.chat_payment_available ? <Button icon={AddIcon} className={view.cards.length > 0 ? "mt-8" : "mt-4"} onClick={start}>{t("cards.add")}</Button> : null}
        <p role="status" className={note ? "mt-3 text-sm text-ink-muted" : "sr-only"}>{note ? t(`cards.${note}`) : ""}</p>
      </Panel>
      <Link href="/account" className={`${buttonVariants({ variant: "ghost" })} -ml-4 w-fit`}>{t("account.addresses.back")}</Link>
    </main>
  );
}
