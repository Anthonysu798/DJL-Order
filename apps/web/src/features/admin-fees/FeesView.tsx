// DJL Order's fee per order (specs/09 §6, ADM-011): what is in force, what waits for a second person, what was decided.
"use client";
import type { FeePolicies, FeePolicyRow, FeeProposalRow } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { FeeDecisions } from "./FeeDecisions.tsx";
import { ProposeFee } from "./ProposeFee.tsx";

type Terms = Pick<FeePolicyRow, "store_name" | "store_id" | "payer" | "amount_cents" | "effective_from" | "effective_to">;

/** One line of terms: where, how much, who pays, from when. The end shown is the last full day. */
export function FeeTermsLine({ x }: { readonly x: Terms }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string | number) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: ADMIN_TIME_ZONE }).format(new Date(at)); // with the year
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <span className="m-tnum w-20 font-display text-[22px] leading-none font-medium text-ink">{formatCents(x.amount_cents, locale)}</span>
      <span className="min-w-0 flex-1 basis-48">
        <span className="block text-[15px] font-medium break-words text-ink">{x.store_id ? x.store_name ?? x.store_id : t("tools.fees.everywhere")}</span>
        <span className="block text-sm text-ink-muted">{t(`tools.fees.payer.${x.payer}`)}</span>
      </span>
      <span className="m-tnum text-sm text-ink-muted">{x.effective_to ? t("tools.fees.between", { from: day(x.effective_from), to: day(Date.parse(x.effective_to) - 1) }) : t("tools.fees.from", { from: day(x.effective_from) })}</span>
    </div>
  );
}

function Decided({ rows }: { readonly rows: readonly FeeProposalRow[] }) {
  const t = useT();
  if (rows.length === 0) return null;
  return (
    <Panel title={t("tools.fees.decided")} bodyClassName="py-0">
      <ul className="divide-y divide-line">
        {rows.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 py-4">
            <FeeTermsLine x={p} />
            <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
              <StatusChip tone={p.status === "APPROVED" ? "success" : "neutral"}>{t(p.status === "APPROVED" ? "tools.fees.status.APPROVED" : "tools.fees.status.REJECTED")}</StatusChip>
              <span className="min-w-0 break-words">{p.reason}</span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The default, and every store that differs from it or has a change coming. Stores on the same terms fold into one line. */
function InForce({ rows }: { readonly rows: readonly FeePolicyRow[] }) {
  const t = useT();
  const base = rows.find((x) => !x.store_id);
  const several = (x: FeePolicyRow) => rows.filter((y) => y.store_id === x.store_id).length > 1;
  const plain = (x: FeePolicyRow) => x.store_id !== null && !x.effective_to && !several(x) && x.payer === base?.payer && x.amount_cents === base.amount_cents;
  const same = rows.filter(plain);
  const line = (x: FeePolicyRow) => <li key={x.id} className="py-4"><FeeTermsLine x={x} /></li>;
  return (
    <Panel title={t("tools.fees.current")} description={t("tools.fees.everywhereHint")} bodyClassName="py-0">
      {rows.length === 0 ? <p className="py-4 text-sm text-ink-subtle">{t("tools.fees.noCurrent")}</p> : <ul className="divide-y divide-line">{rows.filter((x) => !plain(x)).map(line)}</ul>}
      {same.length > 0 ? (
        <details className="border-t border-line">
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{t("tools.fees.same", { count: same.length })}</summary>
          <ul className="divide-y divide-line border-t border-line">{same.map(line)}</ul>
        </details>
      ) : null}
    </Panel>
  );
}

export function FeesView({ initial, theme }: { readonly initial: FeePolicies; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const [fees, setFees] = useState(initial);
  const [writing, setWriting] = useState(false);
  return (
    <>
      <AdminHeader title={t("tools.fees.title")} theme={theme} />
      <PageBody>
        <div className="-mt-1 flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-prose text-[15px] text-ink-muted">{t("tools.fees.lead")}</p>
          {fees.may_propose ? <Button variant="primary" onClick={() => setWriting(true)}>{t("tools.fees.propose")}</Button> : null}
        </div>
        <FeeDecisions fees={fees} onChanged={setFees} />
        <InForce rows={fees.current} />
        <Decided rows={fees.proposals.filter((p) => p.status !== "PENDING")} />
      </PageBody>
      {writing ? <ProposeFee onClose={() => setWriting(false)} onChanged={setFees} /> : null}
    </>
  );
}
