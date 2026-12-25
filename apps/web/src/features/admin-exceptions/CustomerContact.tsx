// A customer's phone or email, one at a time, with a reason that lands in the audit log (09 §12, ADM-014). Kept only in
// this component's memory: hiding it or leaving the page forgets it.
"use client";
import type { OrderTimeline, RevealPiiBody, RevealPiiResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { useAdminRole } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const FIELDS = ["PHONE", "EMAIL"] as const satisfies readonly RevealPiiBody["field"][];

export function CustomerContact({ order }: { readonly order: OrderTimeline }) {
  const t = useT();
  const role = useAdminRole();
  const action = useAdminAction();
  const [asking, setAsking] = useState<RevealPiiBody["field"] | null>(null);
  const [shown, setShown] = useState<RevealPiiResult | null>(null);
  if (role === "FINANCE") return null;
  const mine = role !== "SUPPORT" || order.exceptions.some((x) => x.assigned_to_me && x.status !== "RESOLVED");
  return (
    <Panel title={t("admin.order.contact.title")}>
      <div className="flex flex-col gap-3">
        {shown ? null : <p className="text-sm text-ink-subtle">{t(mine ? "admin.order.contact.hint" : "admin.order.contact.takeFirst")}</p>}
        {shown ? (
          <div role="status" className="flex flex-col gap-1">
            <p className="text-sm text-ink-subtle">{[shown.name, t(`admin.order.contact.${shown.field}`)].filter(Boolean).join(" · ")}</p>
            <p className="m-tnum text-lg font-medium break-all text-ink">{shown.value ?? t("admin.order.contact.missing")}</p>
            <Button variant="ghost" flush="start" className="w-fit" onClick={() => setShown(null)}>{t("admin.order.contact.hide")}</Button>
          </div>
        ) : mine ? (
          <div className="flex flex-wrap gap-2">{FIELDS.map((f) => <Button key={f} onClick={() => setAsking(f)}>{t(`admin.order.contact.show${f}`)}</Button>)}</div>
        ) : null}
      </div>
      {asking ? (
        <ConfirmSheet title={t(`admin.order.contact.show${asking}`)} effect={t("admin.order.contact.effect")} confirm={t(`admin.order.contact.show${asking}`)}
          ask="reason" max={500} done={t("admin.order.contact.done")} action={action} onClose={() => setAsking(null)}
          onConfirm={async (reason) => setShown(await apiCall<RevealPiiResult>("POST", `/v1/admin/orders/${order.order_id}/reveal-pii`, { field: asking, reason }))} />
      ) : null}
    </Panel>
  );
}
