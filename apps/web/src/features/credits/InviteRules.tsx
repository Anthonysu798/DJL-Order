// The terms of an invitation, the same words before and after sign-in.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Section } from "@maple/ui";

export function InviteRules({ offer }: { readonly offer: GrowthOffer }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <Section title={t("growth.invite.rulesTitle")}>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] text-ink-muted">
        <li>{t("growth.invite.rule1")}</li>
        <li>{t("growth.invite.rule2", { min: money(offer.min_food_cents) })}</li>
        <li>{t("growth.invite.rule3", { days: offer.hold_days })}</li>
        <li>{t("growth.invite.rule4", { limit: offer.friends_per_month })}</li>
        <li>{t("growth.credits.how1", { min: money(offer.use_min_food_cents), max: money(offer.use_max_cents) })}</li>
        <li>{t("growth.credits.how2")}</li>
      </ul>
    </Section>
  );
}
