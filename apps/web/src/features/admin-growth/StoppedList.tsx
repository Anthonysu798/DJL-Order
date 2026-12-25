// People who stopped earning because an order that earned them a credit was refunded or disputed, and what they had already used
// of it (EC-267). That is covered by their next credits; nobody asks them for money.
"use client";
import type { AdminGrowth, StoppedPerson } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

export function StoppedList({ data, onChanged, onStale }: PartProps) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [asking, setAsking] = useState<StoppedPerson | null>(null);
  return (
    <Panel title={t("growthConsole.stopped.title")} description={t("growthConsole.stopped.hint")}>
      {data.stopped.length === 0 ? <ConsoleEmpty art="ticket" title={t("growthConsole.stopped.none")} /> : (
        <ul className="-my-3 divide-y divide-line">
          {data.stopped.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-[15px] break-words text-ink">{p.email_masked ?? p.user_id.slice(0, 8)}</span>
                <span className="block text-sm text-ink-subtle">{p.stopped_at ? t("growthConsole.stopped.since", { date: formatDay(p.stopped_at, locale, ADMIN_TIME_ZONE) }) : t("growthConsole.stopped.earns")}</span>
                {p.owes_cents > 0 ? <span className="m-tnum block text-sm text-ink-subtle">{t("growthConsole.stopped.owes", { amount: formatCents(p.owes_cents, locale) })}</span> : null}
              </span>
              {p.stopped_at && data.may_decide_invitations ? <Button size="sm" className="min-h-11" onClick={() => setAsking(p)} aria-label={`${t("growthConsole.stopped.allow")}: ${p.email_masked ?? p.user_id.slice(0, 8)}`}>{t("growthConsole.stopped.allow")}</Button> : null}
            </li>
          ))}
        </ul>
      )}
      {asking ? (
        <ConfirmSheet title={t("growthConsole.stopped.allowTitle")} effect={t("growthConsole.stopped.allowEffect")} confirm={t("growthConsole.stopped.allow")} ask="reason" max={MAX_REASON} done={t("growthConsole.did.allowed")} action={action} onClose={() => setAsking(null)}
          onConfirm={async (note) => onChanged(await apiCall<AdminGrowth>("POST", `/v1/admin/growth/people/${asking.user_id}/allow`, { note }))} />
      ) : null}
    </Panel>
  );
}
