// The terms of an invitation, the same words before and after sign-in.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Icon, Tick02Icon } from "@maple/ui";

export function InviteRules({ offer }: { readonly offer: GrowthOffer }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  const rules = [
    t("growth.invite.rule1"), t("growth.invite.rule2", { min: money(offer.min_food_cents) }), t("growth.invite.rule3", { days: offer.hold_days }), t("growth.invite.rule4", { limit: offer.friends_per_month }),
    t("growth.credits.how1", { min: money(offer.use_min_food_cents), max: money(offer.use_max_cents) }), t("growth.credits.how2"),
  ];
  return (
    <section className="wb-card wb-pad">
      <h2 className="cr-ch">{t("growth.invite.rulesTitle")}</h2>
      <ul className="cr-rules">{rules.map((rule) => <li key={rule}><Icon icon={Tick02Icon} className="i s" /><span>{rule}</span></li>)}</ul>
    </section>
  );
}
