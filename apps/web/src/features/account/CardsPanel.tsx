// The way from the account page to the saved cards (07 §8.4): one row of a card, in the customer site's look.
"use client";
import { useT } from "@maple/i18n";
import { CreditCardIcon, Icon } from "@maple/ui";
import Link from "next/link";

export function CardsPanel() {
  const t = useT();
  return (
    <div className="wb-card">
      <div className="wb-row">
        <span className="wb-ic" aria-hidden="true"><Icon icon={CreditCardIcon} className="i" /></span>
        <div className="wb-tx"><b>{t("cards.title")}</b><span>{t("cards.lead")}</span></div>
        <div className="wb-acts"><Link href="/account/payment-methods" className="btn w d press wb-sm">{t("cards.manage")}</Link></div>
      </div>
    </div>
  );
}
