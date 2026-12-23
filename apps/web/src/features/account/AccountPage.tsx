// /account (07 UX-008): orders first, since that is what people come for; addresses, offers and data beside them.
"use client";
import type { AccountAddress, AccountOrders, AccountView } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { accountApi } from "./accountApi.ts";
import { AddressBook } from "./AddressBook.tsx";
import { OrderList } from "./OrderList.tsx";
import { DataPanel, OffersPanel } from "./PrivacyPanel.tsx";

interface Props { readonly me: AccountView; readonly orders: AccountOrders; readonly addresses: readonly AccountAddress[] }

export function AccountPage({ me, orders, addresses }: Props) {
  const t = useT();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => { setLeaving(true); await accountApi.signOut().catch(() => undefined); router.refresh(); setLeaving(false); };
  return (
    <main id="main" className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 px-4 py-8 pb-16 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] leading-tight font-medium text-ink sm:text-[36px]">{t("account.title")}</h1>
          <p className="mt-1 text-[15px] break-words text-ink-muted">{[me.name, me.email_masked].filter(Boolean).join(" · ")}</p>
        </div>
        <Button variant="ghost" flush="end" busy={leaving} onClick={() => void signOut()}>{t("account.signOut")}</Button>
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_380px]">
        <OrderList first={orders} timeZone={FALLBACK_TIME_ZONE} />
        <div className="flex flex-col gap-6">
          <AddressBook first={addresses} />
          <OffersPanel on={me.marketing_email} />
          <DataPanel deletion={me.deletion} />
        </div>
      </div>
    </main>
  );
}
