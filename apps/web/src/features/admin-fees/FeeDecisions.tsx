// Changes that wait: tell the restaurants when someone will pay more, then a second person approves. The page says which
// of the two is next; the API refuses anything out of order.
"use client";
import type { FeeDecision, FeePolicies, FeeProposalRow } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { FeeTermsLine } from "./FeesView.tsx";

type Choice = FeeDecision["action"];
const WORDS: OwnWords = { COSIGN_REQUIRED: "tools.errors.COSIGN_REQUIRED" };
interface Asking { readonly p: FeeProposalRow; readonly choice: Choice }

function Pending({ p, mayDecide, onAsk }: { readonly p: FeeProposalRow; readonly mayDecide: boolean; readonly onAsk: (c: Choice) => void }) {
  const t = useT();
  const locale = useLocale();
  const mustTell = p.needs_notice && !p.notified_at;
  const notice = p.notified_at ? t("tools.fees.told", { time: formatScheduled(p.notified_at, locale, ADMIN_TIME_ZONE) }) : t(p.needs_notice ? "tools.fees.notice" : "tools.fees.noNotice", { count: p.affected_stores });
  return (
    <li className="flex flex-col gap-3 py-4">
      <FeeTermsLine x={p} />
      <p className="max-w-prose text-[15px] break-words text-ink">{p.reason}</p>
      <p className="m-tnum text-sm text-ink-subtle">{notice}{p.by_me ? ` ${t("tools.fees.mine")}` : ""}</p>
      <div className="flex flex-wrap gap-2">
        {mayDecide && mustTell ? <Button variant="primary" onClick={() => onAsk("notify")}>{t("tools.fees.notify")}</Button> : null}
        {mayDecide && !mustTell && !p.by_me ? <Button variant="primary" onClick={() => onAsk("approve")}>{t("tools.fees.approve")}</Button> : null}
        {mayDecide || p.by_me ? <Button onClick={() => onAsk("reject")}>{t(p.by_me ? "tools.fees.takeBack" : "tools.fees.reject")}</Button> : null}
      </div>
    </li>
  );
}

export function FeeDecisions({ fees, onChanged }: { readonly fees: FeePolicies; readonly onChanged: (f: FeePolicies) => void }) {
  const t = useT();
  const action = useAdminAction(() => { void apiCall<FeePolicies>("GET", "/v1/admin/fee-policies").then(onChanged, () => undefined); }, WORDS);
  const [asking, setAsking] = useState<Asking | null>(null);
  const pending = fees.proposals.filter((p) => p.status === "PENDING");
  return (
    <Panel title={t("tools.fees.pending")}>
      {pending.length === 0 ? <ConsoleEmpty art="food" title={t("tools.fees.nonePending")} /> : (
        <ul className="-my-4 divide-y divide-line">{pending.map((p) => <Pending key={p.id} p={p} mayDecide={fees.may_decide} onAsk={(choice) => setAsking({ p, choice })} />)}</ul>
      )}
      {asking ? (
        <ConfirmSheet title={t(`tools.fees.confirm.${asking.choice}`)} effect={t(`tools.fees.effect.${asking.choice}`)} confirm={t(asking.choice === "reject" && asking.p.by_me ? "tools.fees.takeBack" : `tools.fees.${asking.choice}`)}
          ask="reason" max={500} done={t(asking.choice === "reject" && asking.p.by_me ? "tools.fees.did.takeBack" : `tools.fees.did.${asking.choice}`)} action={action} onClose={() => setAsking(null)}
          onConfirm={async (reason) => onChanged(await apiCall<FeePolicies>("POST", `/v1/admin/fee-policies/proposals/${asking.p.id}/decision`, { action: asking.choice, reason }))}>
          <FeeTermsLine x={asking.p} />
        </ConfirmSheet>
      ) : null}
    </Panel>
  );
}
