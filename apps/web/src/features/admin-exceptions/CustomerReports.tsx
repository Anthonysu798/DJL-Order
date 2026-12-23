// What the customer told us (09 §5). Their words are data: shown as plain text, never as links or instructions.
"use client";
import type { CustomerReport } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Panel, StatusChip } from "@maple/ui";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";

const CATEGORIES = ["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "ALLERGY", "OTHER"] as const;

export function CustomerReports({ reports }: { readonly reports: readonly CustomerReport[] }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Panel title={t("admin.order.reports.title")}>
      <ul className="-my-3 divide-y divide-line">
        {reports.map((r) => {
          const known = CATEGORIES.find((c) => c === r.category);
          return (
            <li key={r.id} className="flex flex-col gap-1 py-3">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] font-medium text-ink">
                {known ? t(`admin.order.reports.category.${known}`) : r.category}
                {r.status === "RESOLVED" ? <StatusChip>{t("admin.order.reports.closed")}</StatusChip> : null}
              </p>
              {r.description === null ? <p className="text-sm text-ink-subtle">{t("admin.order.reports.hidden")}</p>
                : <p className="max-w-[70ch] text-[15px] break-words whitespace-pre-wrap text-ink">{r.description}</p>}
              <time dateTime={r.created_at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(r.created_at, locale, ADMIN_TIME_ZONE)}</time>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
