// The way from the account page to credits and invitations.
"use client";
import { useT } from "@maple/i18n";
import { buttonVariants, Section } from "@maple/ui";
import Link from "next/link";

export function CreditsPanel() {
  const t = useT();
  const look = `${buttonVariants({ variant: "secondary", shape: "key" })} w-fit`;
  return (
    <Section title={t("growth.credits.title")} description={t("growth.credits.panelLead")}>
      <div className="flex flex-wrap gap-3">
        <Link href="/account/credits" className={look}>{t("growth.credits.panelOpen")}</Link>
        <Link href="/account/invite" className={look}>{t("growth.credits.panelInvite")}</Link>
      </div>
    </Section>
  );
}
