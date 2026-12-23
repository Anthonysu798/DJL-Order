// /m/finance/disputes/[orderId] (04 §8): the order's record for the bank, on paper or as a PDF. Only the record prints.
// Every line is something that was saved when it happened; this page only lays it out.
"use client";
import type { DisputeRecord } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { AmountRow, Banner, Button, buttonVariants, Icon, PageBody, PrinterIcon, Skeleton } from "@maple/ui";
import Link from "next/link";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { ReceiptSheet } from "../order-tracking/index.ts";
import { useRead } from "./useRead.ts";

export function DisputeRecordPage({ orderId, theme }: { readonly orderId: string; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const { store, role } = useStore();
  return (
    <>
      <MerchantHeader title={t("shell.nav.finance")} theme={theme} />
      <PageBody>
        {role === "STAFF" ? <Banner tone="info">{t("shell.errors.roleNotAllowed")}</Banner> : <Loaded key={store.id} storeId={store.id} orderId={orderId} />}
      </PageBody>
    </>
  );
}

function Loaded({ storeId, orderId }: { readonly storeId: string; readonly orderId: string }) {
  const t = useT();
  const { state, retry } = useRead<DisputeRecord>(`/v1/merchant/stores/${storeId}/disputes/${orderId}`);
  const back = <Link href="/m/finance" className={buttonVariants({ variant: "ghost" })}>{t("payments.finance.disputed.page.back")}</Link>;
  if (state.kind === "loading") return <Skeleton className="h-96 max-w-[680px]" />;
  if (state.kind === "error" && state.missing) return <div className="flex flex-col items-start gap-4"><Banner tone="info">{t("payments.finance.disputed.page.missing")}</Banner>{back}</div>;
  if (state.kind === "error") return <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.disputed.failed")}</Banner>;
  return (
    <div className="flex max-w-[680px] flex-col gap-6">
      <p className="text-[15px] text-ink-muted">{t("payments.finance.disputed.page.lead")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => window.print()}><Icon icon={PrinterIcon} />{t("payments.finance.disputed.page.print")}</Button>
        {back}
      </div>
      <Record r={state.data} />
    </div>
  );
}

function Record({ r }: { readonly r: DisputeRecord }) {
  const t = useT();
  const locale = useLocale();
  const at = (time: string) => formatScheduled(time, locale, r.receipt.store_timezone, true);
  return (
    <article data-print-only className="flex flex-col gap-8">
      <section>
        <h2 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-ink">{t("payments.finance.disputed.page.title", { code: r.receipt.short_code })}</h2>
        <dl className="mt-4">
          <AmountRow label={t("payments.finance.disputed.page.claim")} value={t(`payments.finance.disputed.reason.${r.dispute.reason}`)} />
          <AmountRow label={t("payments.finance.disputed.page.amount")} value={formatCents(r.dispute.amount_cents, locale)} />
          <AmountRow label={t("payments.finance.disputed.page.name")} value={r.customer_name} />
        </dl>
      </section>
      <section>
        <h3 className="font-display text-lg font-medium text-ink">{t("payments.finance.disputed.page.happened")}</h3>
        <ol className="mt-3 divide-y divide-line">
          {r.steps.map((s) => (
            <li key={`${s.step}-${s.at}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2 text-[15px]">
              <span className="min-w-0 text-ink">{t(`payments.finance.disputed.step.${s.step}`)}</span>
              <time dateTime={s.at} className="m-tnum text-sm text-ink-muted">{at(s.at)}</time>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-ink-muted">{t("payments.finance.disputed.page.price")}</p>
        <p className="mt-1 text-sm text-ink-muted">{t("payments.finance.disputed.page.updates", { count: r.updates_sent })}</p>
      </section>
      <ReceiptSheet r={r.receipt} title="h3" />
      <p className="text-sm text-ink-subtle">{t("payments.finance.disputed.page.source")}</p>
    </article>
  );
}
