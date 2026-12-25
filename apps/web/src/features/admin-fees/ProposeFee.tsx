// Write a fee change down (specs/09 §6). Nothing changes until an ADMIN who isn't this person approves it.
"use client";
import type { FeePayer, FeePolicies } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { readFeeForm, today, type FeeForm, type FeeProblem } from "./feeForm.ts";

const PAYERS = ["CUSTOMER", "MERCHANT", "NONE"] as const satisfies readonly FeePayer[];
/** Only for one store: there "not found" is the id that was typed. */
const WORDS: OwnWords = { NOT_FOUND: "admin.switches.noStore" };
const SELECT = "min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink";

export function ProposeFee({ onClose, onChanged }: { readonly onClose: () => void; readonly onChanged: (f: FeePolicies) => void }) {
  const t = useT();
  const [now] = useState(() => Date.now());
  const [f, setF] = useState<FeeForm>({ oneStore: false, storeId: "", payer: "CUSTOMER", amount: "", first: "", last: "" });
  const action = useAdminAction(undefined, f.oneStore ? WORDS : undefined);
  const [seen, setSeen] = useState<ReadonlySet<FeeProblem>>(new Set());
  const set = (part: Partial<FeeForm>) => setF((x) => ({ ...x, ...part }));
  const { problems, terms } = readFeeForm(f, now, ADMIN_TIME_ZONE);
  const wrong = (p: FeeProblem) => seen.has(p) && problems.includes(p);
  const leave = (p: FeeProblem) => () => setSeen((s) => new Set(s).add(p));
  return (
    <ConfirmSheet title={t("tools.fees.formTitle")} effect={t("tools.fees.formEffect")} confirm={t("tools.fees.submit")} ask="reason" max={500} ready={terms !== null} done={t("tools.fees.did.propose")} action={action} onClose={onClose}
      onConfirm={async (reason) => { if (terms) onChanged(await apiCall<FeePolicies>("POST", "/v1/admin/fee-policies/proposals", { ...terms, reason })); }}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fee-where" className="text-sm font-medium text-ink">{t("tools.fees.where")}</label>
        <select id="fee-where" aria-describedby="fee-where-hint" className={SELECT} value={f.oneStore ? "one" : "all"} onChange={(e) => set({ oneStore: e.target.value === "one" })}>
          <option value="all">{t("tools.fees.everywhere")}</option><option value="one">{t("tools.fees.oneStore")}</option>
        </select>
        <p id="fee-where-hint" className="text-sm text-ink-subtle">{t("tools.fees.everywhereHint")}</p>
      </div>
      {f.oneStore ? <Field label={t("admin.switches.store")} hint={t("admin.switches.storeHint")} error={wrong("store") ? t("admin.switches.impactInvalid") : null} maxLength={36} value={f.storeId} onBlur={leave("store")} onChange={(e) => set({ storeId: e.target.value })} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fee-payer" className="text-sm font-medium text-ink">{t("tools.fees.who")}</label>
        <select id="fee-payer" className={SELECT} value={f.payer} onChange={(e) => set({ payer: PAYERS.find((p) => p === e.target.value) ?? "CUSTOMER" })}>
          {PAYERS.map((p) => <option key={p} value={p}>{t(`tools.fees.payer.${p}`)}</option>)}
        </select>
      </div>
      {f.payer === "NONE" ? null : <Field label={t("tools.fees.amount")} hint={t("tools.fees.amountHint")} error={wrong("amount") ? t("tools.fees.amountWrong") : null} inputMode="decimal" maxLength={8} value={f.amount} onBlur={leave("amount")} onChange={(e) => set({ amount: e.target.value })} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field type="date" label={t("tools.fees.starts")} hint={t("tools.fees.startsHint")} error={wrong("first") ? t("tools.fees.startsWrong") : null} min={today(now, ADMIN_TIME_ZONE)} value={f.first} onBlur={leave("first")} onChange={(e) => set({ first: e.target.value })} />
        <Field type="date" label={t("tools.fees.ends")} hint={t("tools.fees.endsHint")} error={wrong("last") ? t("tools.fees.endsWrong") : null} min={f.first || undefined} value={f.last} onBlur={leave("last")} onChange={(e) => set({ last: e.target.value })} />
      </div>
    </ConfirmSheet>
  );
}
