// Refunds already on the order, newest first: how much, why, by whom and where it stands. State is in words.
"use client";
import type { RefundRow } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { StatusChip, type Tone } from "@maple/ui";
import type { ReactNode } from "react";
import { REFUND_REASONS } from "./refundModel.ts";

const TONE: Record<RefundRow["status"], Tone> = {
  REQUESTED: "warning", APPROVED: "neutral", SUBMITTED: "neutral", SUCCEEDED: "success", FAILED: "danger", REJECTED: "neutral", UNKNOWN: "warning",
};
const REASONS = [...REFUND_REASONS, "CANCELED_AFTER_CAPTURE"] as const;

export function RefundHistory({ refunds, timeZone, actions }: { readonly refunds: readonly RefundRow[]; readonly timeZone: string; readonly actions?: (r: RefundRow) => ReactNode }) {
  const t = useT();
  const locale = useLocale();
  if (refunds.length === 0) return <p className="text-sm text-ink-subtle">{t("refund.none")}</p>;
  return (
    <ul className="-my-3 divide-y divide-line">
      {refunds.map((r) => {
        const reason = REASONS.find((x) => x === r.reason);
        return (
          <li key={r.refund_id} className="flex flex-col gap-1.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="m-tnum font-display text-lg font-medium text-ink">{formatCents(r.amount_cents, locale)}</span>
              <StatusChip tone={TONE[r.status]}>{t(`refund.status.${r.status}`)}</StatusChip>
            </div>
            <p className="text-sm text-ink-muted">{[reason ? t(`refund.reason.${reason}`) : r.reason, t(`refund.from.${r.by}`)].join(" · ")}</p>
            <time dateTime={r.created_at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(r.created_at, locale, timeZone)}</time>
            {actions?.(r)}
          </li>
        );
      })}
    </ul>
  );
}
