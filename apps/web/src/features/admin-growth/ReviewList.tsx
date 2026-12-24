// Invitations whose week is over: what is unusual about each, then yes or no. While the pilot runs, every one comes here.
"use client";
import type { AdminGrowth, ReferralReview } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

function Review({ r, onAsk }: { readonly r: ReferralReview; readonly onAsk: (approve: boolean) => void }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string) => formatDay(at, locale, ADMIN_TIME_ZONE);
  const email = (e: string | null) => e ?? "–";
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-col gap-1">
        <p className="text-[15px] font-medium break-words text-ink">{t("growthConsole.reviews.order", { code: r.order.short_code, store: r.order.store_name, food: formatCents(r.order.food_cents, locale), date: day(r.order.completed_at) })}</p>
        <p className="text-sm break-words text-ink-muted">{t("growthConsole.reviews.friend", { email: email(r.friend.email_masked), orders: r.friend.orders, date: day(r.friend.since) })}</p>
        <p className="text-sm break-words text-ink-muted">{t("growthConsole.reviews.inviter", { email: email(r.inviter.email_masked), orders: r.inviter.orders, paid: r.inviter.paid_friends, date: day(r.inviter.since) })}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {r.flags.length === 0 ? <li><StatusChip tone="success">{t("growthConsole.reviews.clean")}</StatusChip></li>
          : r.flags.map((f) => <li key={f}><StatusChip tone="warning" className="h-auto py-1.5 whitespace-normal">{t(`growthConsole.reviews.flag.${f}`)}</StatusChip></li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onAsk(true)} aria-label={`${t("growthConsole.reviews.approve")}: ${r.order.short_code}`}>{t("growthConsole.reviews.approve")}</Button>
        <Button variant="ghost" onClick={() => onAsk(false)} aria-label={`${t("growthConsole.reviews.refuse")}: ${r.order.short_code}`}>{t("growthConsole.reviews.refuse")}</Button>
      </div>
    </li>
  );
}

export function ReviewList({ data, onChanged, onStale }: PartProps) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [asking, setAsking] = useState<{ readonly r: ReferralReview; readonly approve: boolean } | null>(null);
  const each = data.terms.referral_each_cents;
  const word = asking?.approve ? "approve" : "refuse";
  return (
    <Panel title={t("growthConsole.reviews.title")} description={t("growthConsole.reviews.hint")}>
      {data.reviews.length === 0 ? <p className="text-[15px] text-ink-muted">{t("growthConsole.reviews.none")}</p>
        : <ul className="-my-4 divide-y divide-line">{data.reviews.map((r) => <Review key={r.referral_id} r={r} onAsk={(approve) => setAsking({ r, approve })} />)}</ul>}
      {asking ? (
        <ConfirmSheet title={t(`growthConsole.reviews.${word}Title`)} danger={!asking.approve} confirm={t(`growthConsole.reviews.${word}`)} ask="reason" max={MAX_REASON} action={action} onClose={() => setAsking(null)}
          effect={asking.approve ? t("growthConsole.reviews.approveEffect", { each: formatCents(each, locale), both: formatCents(2 * each, locale) }) : t("growthConsole.reviews.refuseEffect")}
          onConfirm={async (note) => onChanged(await apiCall<AdminGrowth>("POST", `/v1/admin/growth/referrals/${asking.r.referral_id}`, { approve: asking.approve, expected_version: asking.r.version, note }))} />
      ) : null}
    </Panel>
  );
}
