// Orders whose charge a bank is questioning (08 §8), the ones waiting for an answer first. Shown only when there are any:
// most restaurants never have one. The answer itself is given in Stripe's own panel below.
"use client";
import type { StoreDispute, StoreDisputes } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, Panel, StatusChip, type Tone } from "@maple/ui";
import Link from "next/link";
import { useStore } from "../merchant-shell/index.ts";
import { useRead } from "./useRead.ts";

const TONE: Record<StoreDispute["status"], Tone> = { NEEDS_RESPONSE: "warning", UNDER_REVIEW: "neutral", WON: "success", LOST: "danger", CLOSED: "neutral" };

export function DisputeList({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const { state, retry } = useRead<StoreDisputes>(`/v1/merchant/stores/${storeId}/disputes`);
  if (state.kind === "loading" || (state.kind === "ready" && state.data.disputes.length === 0)) return null;
  return (
    <Panel title={t("payments.finance.disputed.title")} description={t("payments.finance.disputed.hint")}>
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.disputed.failed")}</Banner>
        : <ul className="divide-y divide-line">{state.data.disputes.map((d) => <Row key={`${d.order_id}-${d.opened_at}`} d={d} />)}</ul>}
    </Panel>
  );
}

function Row({ d }: { readonly d: StoreDispute }) {
  const t = useT();
  const locale = useLocale();
  const { store } = useStore();
  const day = (at: string) => formatDay(at, locale, store.timeZone);
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="m-tnum text-[15px] font-medium text-ink">{d.short_code} · {formatCents(d.amount_cents, locale)}</p>
        <p className="mt-0.5 text-sm text-ink-muted">{t(`payments.finance.disputed.reason.${d.reason}`)}</p>
      </div>
      <div className="flex flex-col gap-0.5">
        <StatusChip tone={TONE[d.status]}>{t(`payments.finance.disputed.status.${d.status}`)}</StatusChip>
        <span className={`m-tnum text-sm ${d.respond_by ? "font-medium text-ink" : "text-ink-subtle"}`}>
          {d.respond_by ? t("payments.finance.disputed.respondBy", { date: day(d.respond_by) }) : t("payments.finance.disputed.opened", { date: day(d.opened_at) })}
        </span>
      </div>
      <Link href={`/m/finance/disputes/${d.order_id}`} aria-label={t("payments.finance.disputed.recordLabel", { code: d.short_code })} className={buttonVariants({ variant: "secondary" })}>{t("payments.finance.disputed.record")}</Link>
    </li>
  );
}
