// Money changes that wait for a second person: a new offer, and an e-Transfer that was sent (09 §6.1). The server refuses the person who
// asked, and two people without an admin.
"use client";
import type { AdminGrowth, GrowthProposal, GrowthTerms } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { FIELDS, isMoney, LABEL } from "./OfferPanel.tsx";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

/** Only what differs from the offer in force. */
function TermChanges({ from, to }: { readonly from: GrowthTerms; readonly to: GrowthTerms }) {
  const t = useT();
  const locale = useLocale();
  const yes = (on: boolean) => t(on ? "growthConsole.terms.yes" : "growthConsole.terms.no");
  const rows = FIELDS.filter((f) => from[f] !== to[f]).map((f) => ({ label: t(LABEL[f]), a: isMoney(f) ? formatCents(from[f], locale) : String(from[f]), b: isMoney(f) ? formatCents(to[f], locale) : String(to[f]) }));
  if (from.review_every_referral !== to.review_every_referral) rows.push({ label: t("growthConsole.terms.review"), a: yes(from.review_every_referral), b: yes(to.review_every_referral) });
  if (from.unknown_phone !== to.unknown_phone) rows.push({ label: t("growthConsole.terms.unknownPhone"), a: yes(from.unknown_phone === "REFUSE"), b: yes(to.unknown_phone === "REFUSE") });
  return <ul className="m-tnum text-sm text-ink">{rows.map((r) => <li key={r.label}>{t("growthConsole.proposals.change", { label: r.label, from: r.a, to: r.b })}</li>)}</ul>;
}

function Details({ p, now }: { readonly p: GrowthProposal; readonly now: GrowthTerms }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px] font-medium break-words text-ink">{p.kind === "TERMS" ? t("growthConsole.proposals.terms") : t("growthConsole.proposals.payout", { amount: formatCents(p.amount_cents, locale), store: p.store_name })}</p>
      {p.kind === "TERMS" ? <TermChanges from={now} to={p.terms} /> : <p className="m-code text-sm break-all text-ink">{t("growthConsole.proposals.reference", { reference: p.reference })}</p>}
      <p className="text-sm break-words text-ink-muted">{p.reason}</p>
      <p className="text-sm text-ink-subtle">{t("growthConsole.proposals.asked", { date: formatDay(p.proposed_at, locale, ADMIN_TIME_ZONE) })}{p.by_me ? ` · ${t("growthConsole.proposals.mine")}` : ""}</p>
    </div>
  );
}

export function ProposalList({ data, onChanged, onStale }: PartProps) {
  const t = useT();
  const action = useAdminAction(onStale);
  const [asking, setAsking] = useState<{ readonly p: GrowthProposal; readonly approve: boolean } | null>(null);
  if (data.proposals.length === 0) return null;
  const no = (p: GrowthProposal) => t(p.by_me ? "growthConsole.proposals.takeBack" : "growthConsole.proposals.refuse");
  return (
    <Panel title={t("growthConsole.proposals.title")} description={t("growthConsole.proposals.hint")}>
      <ul className="-my-4 divide-y divide-line">
        {data.proposals.map((p) => (
          <li key={p.proposal_id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-64"><Details p={p} now={data.terms} /></div>
            {data.may_ask ? (
              <div className="flex flex-wrap gap-2">
                {p.by_me ? null : <Button onClick={() => setAsking({ p, approve: true })}>{t("growthConsole.proposals.approve")}</Button>}
                <Button variant="ghost" onClick={() => setAsking({ p, approve: false })}>{no(p)}</Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {asking ? (
        <ConfirmSheet title={asking.approve ? t("growthConsole.proposals.approve") : no(asking.p)} confirm={asking.approve ? t("growthConsole.proposals.approve") : no(asking.p)} ask="reason" max={MAX_REASON} action={action} onClose={() => setAsking(null)}
          done={t(asking.approve ? "growthConsole.did.proposalApproved" : asking.p.by_me ? "growthConsole.did.proposalBack" : "growthConsole.did.proposalRefused")}
          effect={t(!asking.approve ? "growthConsole.proposals.refuseEffect" : asking.p.kind === "TERMS" ? "growthConsole.proposals.approveTerms" : "growthConsole.proposals.approvePayout")}
          onConfirm={async (note) => onChanged(await apiCall<AdminGrowth>("POST", `/v1/admin/growth/proposals/${asking.p.proposal_id}`, { approve: asking.approve, note }))}>
          <Details p={asking.p} now={data.terms} />
        </ConfirmSheet>
      ) : null}
    </Panel>
  );
}
