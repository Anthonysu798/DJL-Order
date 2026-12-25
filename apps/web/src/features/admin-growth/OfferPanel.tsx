// What an invitation and a full stamp card give, and the month's limit. One person asks for a new offer, a second starts it;
// nothing changes for people who already started under the old one.
"use client";
import type { AdminGrowth, GrowthTerms } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT, type MessageKey } from "@maple/i18n";
import { AmountRow, Button, Field, Panel, SwitchRow } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { fromInput, MONEY_FIELDS, toInput, type OfferField } from "./offerForm.ts";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

export const FIELDS: readonly OfferField[] = ["monthly_budget_cents", "referral_each_cents", "referral_min_food_cents", "hold_days", "per_month_max", "lifetime_max", "reward_cents", "reward_orders", "reward_min_food_cents"];
export const LABEL: Readonly<Record<OfferField, MessageKey>> = {
  monthly_budget_cents: "growthConsole.terms.budget", referral_each_cents: "growthConsole.terms.each", referral_min_food_cents: "growthConsole.terms.minFood", hold_days: "growthConsole.terms.days",
  per_month_max: "growthConsole.terms.perMonth", lifetime_max: "growthConsole.terms.ever", reward_cents: "growthConsole.terms.reward", reward_orders: "growthConsole.terms.orders", reward_min_food_cents: "growthConsole.terms.rewardFood",
};
export const isMoney = (f: OfferField): boolean => (MONEY_FIELDS as readonly string[]).includes(f);

function ChangeOffer({ data, onChanged, onStale, onClose }: PartProps & { readonly onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [input, setInput] = useState(() => toInput(data.terms, locale));
  const next: GrowthTerms | null = fromInput(input);
  return (
    <ConfirmSheet title={t("growthConsole.terms.change")} effect={t("growthConsole.terms.effect")} confirm={t("growthConsole.terms.ask")} ask="reason" max={MAX_REASON} ready={next !== null} done={t("growthConsole.did.asked")} action={action} onClose={onClose}
      onConfirm={async (reason) => onChanged(await apiCall<AdminGrowth>("PUT", "/v1/admin/growth/terms", { terms: next, expected_id: data.terms.id, reason }))}>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <Field key={f} label={t(LABEL[f])} inputMode={isMoney(f) ? "decimal" : "numeric"} value={input[f]} onChange={(e) => setInput({ ...input, [f]: e.target.value })} inputClassName="m-tnum" />
        ))}
      </div>
      <SwitchRow label={t("growthConsole.terms.review")} checked={input.review_every_referral} onChange={(on) => setInput({ ...input, review_every_referral: on })} />
      <SwitchRow label={t("growthConsole.terms.unknownPhone")} checked={input.refuse_unknown_phone} onChange={(on) => setInput({ ...input, refuse_unknown_phone: on })} />
      {next ? null : <p role="alert" className="m-fault">{t("growthConsole.terms.bad")}</p>}
    </ConfirmSheet>
  );
}

export function OfferPanel(p: PartProps) {
  const t = useT();
  const locale = useLocale();
  const [changing, setChanging] = useState(false);
  const { terms } = p.data;
  return (
    <Panel title={t("growthConsole.terms.title")} description={t("growthConsole.terms.since", { date: formatDay(terms.since, locale, ADMIN_TIME_ZONE) })}>
      <dl>
        {FIELDS.map((f) => <AmountRow key={f} label={t(LABEL[f])} value={isMoney(f) ? formatCents(terms[f], locale) : terms[f]} />)}
        <AmountRow label={t("growthConsole.terms.review")} value={t(terms.review_every_referral ? "growthConsole.terms.yes" : "growthConsole.terms.no")} />
        <AmountRow label={t("growthConsole.terms.unknownPhone")} value={t(terms.unknown_phone === "REFUSE" ? "growthConsole.terms.yes" : "growthConsole.terms.no")} />
      </dl>
      {p.data.may_ask ? <Button className="mt-4" onClick={() => setChanging(true)}>{t("growthConsole.terms.change")}</Button> : null}
      {changing ? <ChangeOffer {...p} onClose={() => setChanging(false)} /> : null}
    </Panel>
  );
}
