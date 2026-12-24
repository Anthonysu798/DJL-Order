// /account (07 UX-008): orders first, since that is what people come for; addresses, offers and data beside them.
"use client";
import type { AccountAddress, AccountOrders, AccountView } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CreditsPanel } from "../credits/index.ts";
import { PAGE_TITLE, PART, PLAIN_WIDTH } from "../plain-page/index.ts";
import { accountApi } from "./accountApi.ts";
import { AddressBook } from "./AddressBook.tsx";
import { CardsPanel } from "./CardsPanel.tsx";
import { OrderList } from "./OrderList.tsx";
import { DataPanel, OffersPanel } from "./PrivacyPanel.tsx";

interface Props { readonly me: AccountView; readonly orders: AccountOrders; readonly addresses: readonly AccountAddress[] }

export function AccountPage({ me, orders, addresses }: Props) {
  const t = useT();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => { setLeaving(true); await accountApi.signOut().catch(() => undefined); router.refresh(); setLeaving(false); };
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pt-8 pb-20 sm:pt-12`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={PAGE_TITLE}>{t("account.title")}</h1>
          <p className="mt-1 text-base break-words text-ink-muted">{[me.name, me.email_masked].filter(Boolean).join(" · ")}</p>
        </div>
        <Button variant="ghost" shape="key" flush="end" busy={leaving} onClick={() => void signOut()}>{t("account.signOut")}</Button>
      </div>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] border-t border-line md:grid-cols-[minmax(0,1fr)_340px] md:gap-x-16">
        <div className="py-8"><OrderList first={orders} timeZone={FALLBACK_TIME_ZONE} /></div>
        <div className="min-w-0 md:[&>:first-child]:border-t-0">
          <div className={PART}><AddressBook first={addresses} /></div>
          <div className={PART}><CardsPanel /></div>
          <div className={PART}><CreditsPanel /></div>
          <div className={PART}><OffersPanel on={me.marketing_email} /></div>
          <div className={PART}><DataPanel deletion={me.deletion} /></div>
        </div>
      </div>
    </main>
  );
}
