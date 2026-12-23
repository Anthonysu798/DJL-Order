// Who to call after a food-safety suspension (EC-165): last week's orders, reported problems first. The phone number stays
// behind the recorded reveal on each order's page (09 §12).
"use client";
import type { AdminStoreDetail } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { CodeDisplay, Panel, StatusChip } from "@maple/ui";
import Link from "next/link";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";

export function AffectedOrders({ orders }: { readonly orders: AdminStoreDetail["affected_orders"] }) {
  const t = useT();
  const locale = useLocale();
  const sorted = [...orders].sort((a, b) => Number(b.reported) - Number(a.reported) || b.placed_at.localeCompare(a.placed_at));
  return (
    <Panel title={t("tools.store.affected")} description={t("tools.store.affectedHint")} bodyClassName="py-0">
      {sorted.length === 0 ? <p className="py-4 text-sm text-ink-subtle">{t("tools.store.noneAffected")}</p> : (
        <ul className="divide-y divide-line">
          {sorted.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <Link href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:decoration-ink"><CodeDisplay code={o.short_code} size="sm" /></Link>
              <span className="m-tnum min-w-0 flex-1 text-sm text-ink-muted">{formatScheduled(o.placed_at, locale, ADMIN_TIME_ZONE)}</span>
              {o.reported ? <StatusChip tone="danger">{t("tools.store.reported")}</StatusChip> : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
