// What Stripe sent to the bank (04 §11, 08 §8), the next one, and how long the first takes. Bank details are only ever
// asked for on Stripe's own page (EC-263).
"use client";
import type { PayoutRow, StorePayouts } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, Panel, Skeleton, StatusChip, type Tone } from "@maple/ui";
import { useStore } from "../merchant-shell/index.ts";
import { useRead } from "./useRead.ts";

const TONE: Readonly<Record<PayoutRow["status"], Tone>> = { pending: "neutral", in_transit: "accent", paid: "success", failed: "danger", canceled: "neutral" };
const STRIPE_PAYOUTS = "https://dashboard.stripe.com/payouts";
/** A bank day is the same day everywhere in Canada. */
const bankDay = (day: string) => new Date(`${day}T12:00:00Z`);

export function PayoutList({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const locale = useLocale();
  const { state, retry } = useRead<StorePayouts>(`/v1/merchant/stores/${storeId}/payouts`);
  const body = () => {
    if (state.kind === "loading") return <Skeleton className="h-28 w-full" />;
    if (state.kind === "error") return <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.payout.failed")}</Banner>;
    const { payouts, next, first_pending: first } = state.data;
    return (
      <div className="flex flex-col gap-4">
        {payouts[0]?.status === "failed" ? <Banner tone="danger" action={<a href={STRIPE_PAYOUTS} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary" })}>{t("payments.finance.payout.stripe")}</a>}>{t("payments.finance.payout.failedHelp")}</Banner> : null}
        {next?.arrival_on ? (
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ink">
            <span className="text-[15px]">{t("payments.finance.payout.next")}</span>
            <span className="m-tnum text-2xl font-medium">{formatCents(next.amount_cents, locale)}</span>
            <span className="text-sm text-ink-muted">{t("payments.finance.payout.arrives", { date: formatDay(bankDay(next.arrival_on), locale, "UTC") })}</span>
          </p>
        ) : null}
        {first ? <Banner tone="info">{t("payments.finance.payout.first")}</Banner> : null}
        {payouts.length === 0 ? <p className="text-[15px] text-ink-muted">{t("payments.finance.payout.none")}</p>
          : <ul className="divide-y divide-line border-y border-line">{payouts.map((p) => <Row key={p.id} p={p} />)}</ul>}
      </div>
    );
  };
  return <Panel title={t("payments.finance.payout.title")} description={t("payments.finance.payout.hint")}>{body()}</Panel>;
}

function Row({ p }: { readonly p: PayoutRow }) {
  const t = useT();
  const locale = useLocale();
  const { store } = useStore();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
      <div className="min-w-0">
        <p className="m-tnum text-[15px] font-medium text-ink">{formatCents(p.amount_cents, locale)}</p>
        <p className="text-sm text-ink-subtle">
          {p.amount_cents < 0 ? t("payments.finance.payout.taken")
            : p.arrival_on ? t("payments.finance.payout.arrives", { date: formatDay(bankDay(p.arrival_on), locale, "UTC") }) : t("payments.finance.payout.created", { date: formatDay(p.created_at, locale, store.timeZone) })}
        </p>
      </div>
      <StatusChip tone={TONE[p.status]}>{t(`payments.finance.payout.status.${p.status}`)}</StatusChip>
    </li>
  );
}
