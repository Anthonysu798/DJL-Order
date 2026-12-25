// Invitations whose week is over: what is unusual about each, then yes or no. While the pilot runs, every one comes here. SUPPORT
// writes down what they found; operations or an admin decides.
"use client";
import type { AdminGrowth, ReferralReview } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Notice, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

type Choice = "approve" | "refuse" | "write";

function Review({ r, decides, onAsk }: { readonly r: ReferralReview; readonly decides: boolean; readonly onAsk: (c: Choice) => void }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string) => formatDay(at, locale, ADMIN_TIME_ZONE);
  const email = (e: string | null) => e ?? "–";
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-col gap-1">
        <p className="text-[15px] font-medium break-words text-ink">{t("growthConsole.reviews.order", { code: r.order.short_code, store: r.order.store_name, food: formatCents(r.order.food_cents, locale), date: day(r.order.completed_at) })}</p>
        <p className="text-sm break-words text-ink-subtle">{t("growthConsole.reviews.friend", { email: email(r.friend.email_masked), orders: r.friend.orders, date: day(r.friend.since) })}</p>
        <p className="text-sm break-words text-ink-subtle">{t("growthConsole.reviews.inviter", { email: email(r.inviter.email_masked), orders: r.inviter.orders, paid: r.inviter.paid_friends, date: day(r.inviter.since) })}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {r.flags.length === 0 ? <li><StatusChip tone="success">{t("growthConsole.reviews.clean")}</StatusChip></li>
          : r.flags.map((f) => <li key={f}><StatusChip tone="warning" className="h-auto py-1.5 whitespace-normal">{t(`growthConsole.reviews.flag.${f}`)}</StatusChip></li>)}
      </ul>
      {r.note ? <p className="text-[15px] break-words text-ink">{t("growthConsole.reviews.note", { note: r.note })}</p> : null}
      <div className="flex flex-wrap gap-2">
        {(decides ? ["approve", "refuse", "write"] as const : ["write"] as const).map((c) => (
          <Button key={c} variant={c === "approve" || !decides ? "secondary" : "ghost"} onClick={() => onAsk(c)} aria-label={`${t(`growthConsole.reviews.${c}`)}: ${r.order.short_code}`}>{t(`growthConsole.reviews.${c}`)}</Button>
        ))}
      </div>
    </li>
  );
}

export function ReviewList({ data, onChanged, onStale }: PartProps) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [asking, setAsking] = useState<{ readonly r: ReferralReview; readonly choice: Choice } | null>(null);
  return (
    <Panel title={t("growthConsole.reviews.title")} description={t(data.may_decide_invitations ? "growthConsole.reviews.hint" : "growthConsole.reviews.onlyOps")}>
      {data.phone_lines_unchecked ? <Notice className="mb-4">{t("growthConsole.reviews.lines")}</Notice> : null}
      {data.reviews.length === 0 ? <ConsoleEmpty art="ticket" title={t("growthConsole.reviews.none")} />
        : <ul className="-my-4 divide-y divide-line">{data.reviews.map((r) => <Review key={r.referral_id} r={r} decides={data.may_decide_invitations} onAsk={(choice) => setAsking({ r, choice })} />)}</ul>}
      {asking ? (
        <ConfirmSheet title={t(asking.choice === "write" ? "growthConsole.reviews.write" : `growthConsole.reviews.${asking.choice}Title`)} danger={asking.choice === "refuse"} confirm={t(asking.choice === "write" ? "common.actions.save" : `growthConsole.reviews.${asking.choice}`)}
          ask="reason" max={MAX_REASON} done={t(`growthConsole.did.${asking.choice}`)} action={action} onClose={() => setAsking(null)}
          effect={asking.choice === "approve" ? t("growthConsole.reviews.approveEffect", { each: formatCents(asking.r.each_cents, locale), both: formatCents(asking.r.both_cents, locale) }) : t(`growthConsole.reviews.${asking.choice}Effect`)}
          onConfirm={async (note) => {
            const path = `/v1/admin/growth/referrals/${asking.r.referral_id}` as const;
            const expected_version = asking.r.version;
            onChanged(asking.choice === "write" ? await apiCall<AdminGrowth>("POST", `${path}/note`, { expected_version, note }) : await apiCall<AdminGrowth>("POST", path, { approve: asking.choice === "approve", expected_version, note }));
          }} />
      ) : null}
    </Panel>
  );
}
