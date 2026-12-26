// The way from the account page to credits and invitations: one row in a card, as the account pages of the design draw them.
"use client";
import { useT } from "@maple/i18n";
import { Icon, Ticket01Icon } from "@maple/ui";
import Link from "next/link";
import "./styles/credits.css";

export function CreditsPanel() {
  const t = useT();
  return (
    <section className="wb-card" aria-label={t("growth.credits.title")}>
      <div className="wb-row">
        <span className="wb-ic" aria-hidden="true"><Icon icon={Ticket01Icon} className="i" /></span>
        <span className="wb-tx"><b>{t("growth.credits.title")}</b><span>{t("growth.credits.panelLead")}</span></span>
        <span className="wb-acts">
          <Link href="/account/credits" className="btn w d press wb-sm">{t("growth.credits.panelOpen")}</Link>
          <Link href="/account/invite" className="btn wb-ghost press wb-sm">{t("growth.credits.panelInvite")}</Link>
        </span>
      </div>
    </section>
  );
}
