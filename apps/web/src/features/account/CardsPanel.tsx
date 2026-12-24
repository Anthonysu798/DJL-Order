// The way from the account page to the saved cards (07 §8.4).
"use client";
import { useT } from "@maple/i18n";
import { buttonVariants, Panel } from "@maple/ui";
import Link from "next/link";

export function CardsPanel() {
  const t = useT();
  return (
    <Panel title={t("cards.title")} description={t("cards.lead")}>
      <Link href="/account/payment-methods" className={`${buttonVariants({ variant: "secondary" })} w-fit`}>{t("cards.manage")}</Link>
    </Panel>
  );
}
