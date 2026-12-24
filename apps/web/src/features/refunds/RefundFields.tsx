// Pick items or type an amount, and see what the customer gets back. Shared by the restaurant's sheet and the console.
"use client";
import type { OrderRefunds } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { ChoiceChips, Field, Stepper } from "@maple/ui";
import { amountIsWrong, REFUND_REASONS, type RefundMode, type RefundPick, type RefundReasonChoice } from "./refundModel.ts";
import type { PricedRefund } from "./useRefunds.ts";

const MODES = ["items", "amount"] as const satisfies readonly RefundMode[];

export interface RefundFieldsProps {
  readonly order: OrderRefunds;
  readonly pick: RefundPick;
  readonly reason: RefundReasonChoice | null;
  readonly disabled: boolean;
  readonly onPick: (next: RefundPick) => void;
  readonly onReason: (next: RefundReasonChoice) => void;
}

export function RefundFields({ order, pick, reason, disabled, onPick, onReason }: RefundFieldsProps) {
  const t = useT();
  const locale = useLocale();
  const max = formatCents(order.left_cents, locale);
  return (
    <div className="flex flex-col gap-5">
      {order.credit_cents ? <p className="text-sm text-ink-muted">{t("growth.store.refundNote", { amount: formatCents(order.credit_cents, locale) })}</p> : null}
      <ChoiceChips label={t("refund.by.label")} choices={MODES.map((m) => ({ value: m, label: t(`refund.by.${m}`) }))} value={pick.mode} disabled={disabled}
        onChange={(mode) => onPick({ ...pick, mode })} />
      {pick.mode === "items" ? (
        <ul className="flex flex-col divide-y divide-line">
          {order.items.map((i) => (
            <li key={i.order_item_id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words text-ink">{i.name}</p>
                <p className="text-sm text-ink-subtle">{t("refund.pick.left", { count: i.quantity_left })}</p>
              </div>
              <Stepper value={pick.quantities[i.order_item_id] ?? 0} min={0} max={i.quantity_left} disabled={disabled}
                decreaseLabel={t("refund.pick.less", { name: i.name })} increaseLabel={t("refund.pick.more", { name: i.name })}
                onChange={(n) => onPick({ ...pick, quantities: { ...pick.quantities, [i.order_item_id]: n } })} />
            </li>
          ))}
        </ul>
      ) : (
        <Field label={t("refund.amount")} hint={t("refund.amountHint", { max })} error={amountIsWrong(pick, order) ? t("refund.amountBad", { max }) : null}
          inputMode="decimal" autoComplete="off" maxLength={10} disabled={disabled} value={pick.amount} onChange={(e) => onPick({ ...pick, amount: e.currentTarget.value })}
          inputClassName="m-tnum max-w-40 text-lg" />
      )}
      <ChoiceChips label={t("refund.reasonLabel")} choices={REFUND_REASONS.map((r) => ({ value: r, label: t(`refund.reason.${r}`) }))} value={reason} disabled={disabled} onChange={onReason} />
    </div>
  );
}

export function RefundAmount({ priced }: { readonly priced: PricedRefund }) {
  const t = useT();
  const locale = useLocale();
  if (priced.kind !== "ready") {
    const text = { none: "refund.preview.none", loading: "refund.preview.checking", error: "refund.preview.failed" } as const;
    return <p role="status" className={priced.kind === "error" ? "text-sm text-danger" : "text-sm text-ink-subtle"}>{t(text[priced.kind])}</p>;
  }
  const p = priced.preview;
  const more = [["after", p.left_after_cents], ["feeBack", p.fee_returned_cents], ["owed", p.owed_to_restaurant_cents]] as const;
  return (
    <div role="status"><dl className="m-tnum grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 rounded-sm border border-line bg-sunken px-4 py-3">
      <dt className="text-[15px] text-ink">{t("refund.preview.gets")}</dt>
      <dd className="text-right font-display text-xl font-semibold text-ink">{formatCents(p.amount_cents, locale)}</dd>
      {more.map(([k, cents]) => (cents === undefined || (k !== "after" && cents === 0) ? null : (
        <div key={k} className="contents text-sm text-ink-muted"><dt>{t(`refund.preview.${k}`)}</dt><dd className="text-right">{formatCents(cents, locale)}</dd></div>
      )))}
    </dl></div>
  );
}
