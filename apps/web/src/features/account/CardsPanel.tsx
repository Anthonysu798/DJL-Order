// The way from the account page to the saved cards (07 §8.4).
"use client";
import { useT } from "@maple/i18n";
import { buttonVariants, Section } from "@maple/ui";
import Link from "next/link";

export function CardsPanel() {
  const t = useT();
  return (
    <Section title={t("cards.title")} description={t("cards.lead")}>
      <Link href="/account/payment-methods" className={`${buttonVariants({ variant: "secondary", shape: "key" })} w-fit`}>{t("cards.manage")}</Link>
    </Section>
  );
}
