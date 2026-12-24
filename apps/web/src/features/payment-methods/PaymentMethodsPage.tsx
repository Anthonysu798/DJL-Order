// /account/payment-methods: the cards, and the form to add one in their place. Whether a card may pay from a chat is its own
// switch, off until the person turns it on; every order still needs their tap in the chat (06 §5.9b).
"use client";
import type { SavedCards } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AddIcon, BackIcon, Button, Icon, Notice } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { accountApi } from "../account/index.ts";
import { AddCard } from "./AddCard.tsx";
import { CardRow } from "./CardRow.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { problemOf, type CardProblem } from "./cardsApi.ts";

type Note = "added" | "removed" | "allowed" | "stopped";

export function PaymentMethodsPage({ first }: { readonly first: SavedCards }) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState(first);
  const [adding, setAdding] = useState(false);
  const [returned, setReturned] = useState(false);
  /** What just happened, and to which card, so it is said beside it. */
  const [note, setNote] = useState<{ readonly said: Note; readonly cardId?: string } | null>(null);
  const [problem, setProblem] = useState<CardProblem | null>(null);

  const start = () => { setNote(null); setProblem(null); setReturned(true); setAdding(true); };
  const done = (next: SavedCards, said: Note, cardId?: string) => { setView(next); setNote(cardId ? { said, cardId } : { said }); setProblem(null); setAdding(false); };
  const fail = (e: unknown) => { setNote(null); setProblem(problemOf(e)); setAdding(false); };
  const again = async () => { await accountApi.signOut().catch(() => undefined); router.refresh(); };

  return (
    <main id="main" className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col px-4 pt-4 pb-20 sm:px-6 sm:pt-8">
      <div className="w-full max-w-[600px]">
        {adding ? <AddCard onSaved={(next) => done(next, "added")} onFail={fail} onCancel={() => setAdding(false)} /> : (
          <>
            <Link href="/account" className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-sm pr-2 text-[15px] text-ink-muted transition-colors duration-150 hover:text-ink">
              <Icon icon={BackIcon} />{t("account.addresses.back")}
            </Link>
            <PageTitle className="mt-3" focus={returned}>{t("cards.title")}</PageTitle>
            <p className="mt-2 text-[15px] text-ink-muted">{t(view.chat_payment_available ? "cards.lead" : "cards.notYet")}</p>
            {problem ? (
              <Notice tone="warning" role="alert" className="mt-6" action={problem === "again" ? <Button shape="key" onClick={() => void again()}>{t("cards.againAction")}</Button> : undefined}>
                {t(`cards.${problem}`)}
              </Notice>
            ) : null}
            <CardList view={view} note={note} onChange={done} onFail={fail} onAdd={start} />
          </>
        )}
      </div>
    </main>
  );
}

interface ListProps {
  readonly view: SavedCards;
  readonly note: { readonly said: Note; readonly cardId?: string } | null;
  readonly onChange: (next: SavedCards, note: Note, cardId?: string) => void;
  readonly onFail: (e: unknown) => void;
  readonly onAdd: () => void;
}

function CardList({ view, note, onChange, onFail, onAdd }: ListProps) {
  const t = useT();
  const limits = useId();
  const chat = view.chat_payment_available;
  const some = view.cards.length > 0;
  return (
    <>
      <p role="status" className={note && !note.cardId ? "mt-6 text-[15px] text-ink" : "sr-only"}>{note && !note.cardId ? t(`cards.${note.said}`) : ""}</p>
      {some ? (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {view.cards.map((card) => (
            <CardRow key={card.card_id} card={card} chat={chat} limits={limits} said={note?.cardId === card.card_id ? t(`cards.${note.said}`) : ""} onChange={onChange} onFail={onFail} onAgain={onAdd} />
          ))}
          {chat ? <li><AddRow onAdd={onAdd} /></li> : null}
        </ul>
      ) : (
        <div className="mt-8 border-t border-line pt-6">
          <p className="text-[15px] text-ink">{t("cards.empty")}</p>
          {chat ? <Button variant="primary" shape="key" size="lg" className="mt-4" onClick={onAdd}>{t("cards.add")}</Button> : null}
        </div>
      )}
      {some && (chat || view.cards.some((c) => c.chat_allowed)) ? <p id={limits} className="mt-4 max-w-[60ch] text-sm text-ink-subtle">{t("cards.allowHint")}</p> : null}
    </>
  );
}

/** The next place in the wallet: as large as a card, still empty. */
function AddRow({ onAdd }: { readonly onAdd: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onAdd} className="group flex min-h-[72px] w-full items-center gap-4 text-left text-[15px] font-medium text-ink">
      <span className="grid h-8 w-12 shrink-0 place-items-center rounded-[5px] border border-dashed border-field text-ink-muted transition-colors duration-150 group-hover:border-ink group-hover:text-ink"><Icon icon={AddIcon} /></span>
      <span className="underline-offset-4 group-hover:underline">{t("cards.add")}</span>
    </button>
  );
}
