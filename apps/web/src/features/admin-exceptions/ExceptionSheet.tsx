// One exception: what it means, what to do (the runbook line), and only the actions that fit its type (specs/09 §4).
// There is no "charge again" or "refund again" here on purpose: unknown money outcomes are looked up, never repeated.
"use client";
import type { ExceptionAction, ExceptionActionResult, ExceptionRow } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Sheet } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { sayDone, TextArea, useAdminAction } from "../admin-actions/index.ts";
import { useAdminRole } from "../admin-shell/index.ts";
import { SuggestionCard } from "../admin-suggestions/index.ts";
import { apiCall } from "../api/index.ts";

type Step = "requery_payment" | "mark_pos_confirmed" | "redispatch" | "requery_delivery" | "resolve";
type Code = Extract<ExceptionAction, { action: "resolve" }>["code"];
const CODES = ["PROVIDER_CONFIRMED", "CUSTOMER_CONTACTED", "MERCHANT_CONTACTED", "NO_ACTION_NEEDED", "DUPLICATE", "OTHER"] as const satisfies readonly Code[];
const PAYMENT = new Set<ExceptionRow["type"]>(["PAYMENT_UNKNOWN", "PAYMENT_MISMATCH", "CAPTURE_FAILED", "REFUND_UNKNOWN", "REFUND_FAILED", "DISPUTE_OPENED", "WEBHOOK_CONFLICT", "DELIVERY_PRICE", "CREDIT_MISMATCH", "CREDIT_REPEAT"]);
const REPORTS = new Set<ExceptionRow["type"]>(["ALLERGY_REPORT", "CUSTOMER_REPORT"]);
/** The one step that fits this kind of item, besides closing it. */
const OWN_STEP: Partial<Record<ExceptionRow["type"], Step>> = {
  PAYMENT_UNKNOWN: "requery_payment", POS_UNKNOWN: "mark_pos_confirmed", DELIVERY_NO_COURIER: "redispatch", DELIVERY_UNKNOWN: "requery_delivery",
};
const STEP_LABEL = { requery_payment: "admin.exceptions.requery", mark_pos_confirmed: "admin.exceptions.confirmPos", redispatch: "admin.exceptions.redispatch", requery_delivery: "admin.exceptions.requeryDelivery", resolve: "admin.exceptions.resolve" } as const;

const closedAs = (code: string, t: ReturnType<typeof useT>) => {
  const known = [...CODES, "AUTO_CLEARED" as const].find((c) => c === code);
  return known ? t(`admin.exceptions.codes.${known}`) : code;
};

function bodyFor(step: Step, version: number, text: string, code: Code): ExceptionAction {
  if (step === "requery_payment") return { action: step, reason: text };
  if (step !== "resolve") return { action: step, expected_version: version, reason: text };
  return { action: step, expected_version: version, code, note: text };
}

export function ExceptionSheet({ x, onClose, onChanged }: { readonly x: ExceptionRow; readonly onClose: () => void; readonly onChanged: () => void }) {
  const t = useT();
  const role = useAdminRole();
  const action = useAdminAction(onChanged);
  const [step, setStep] = useState<Step | null>(null);
  const [text, setText] = useState("");
  const [code, setCode] = useState<Code>(REPORTS.has(x.type) ? "CUSTOMER_CONTACTED" : "PROVIDER_CONFIRMED");
  const [result, setResult] = useState<string | null>(null);
  // The suggestion whose step is open (09 §9): the action is then sent through it, so the run log knows it was applied.
  const [applying, setApplying] = useState<string | null>(null);
  const mayAct = x.status !== "RESOLVED" && (role === "OPS" || role === "ADMIN" || (role === "FINANCE" && PAYMENT.has(x.type)) || (role === "SUPPORT" && REPORTS.has(x.type)));
  const own = OWN_STEP[x.type];
  const steps: Step[] = own ? [own, "resolve"] : ["resolve"];

  const post = (body: ExceptionAction) => action.run(async () => {
    const r = await apiCall<ExceptionActionResult>("POST", applying && body.action === step ? `/v1/admin/assistant/suggestions/${applying}/apply` : `/v1/admin/exceptions/${x.id}/actions`, body);
    if (r.requery) setResult(t(`admin.exceptions.requeryResult.${r.requery.applied}`, { status: r.requery.provider_status }));
    onChanged();
    // What the provider answered is shown in the sheet in its own words; a green note on top of "no change" would mislead.
    if (!r.requery) sayDone(t(`admin.exceptions.did.${body.action}`));
  });
  const send = async () => {
    if (!step || !(await post(bodyFor(step, x.version, text.trim(), code)))) return;
    setText("");
    setStep(null);
    setApplying(null);
    if (step === "resolve") onClose();
  };
  const facts = Object.entries(x.details).filter(([, v]) => v !== null);
  return (
    <Sheet busy={action.busy} open onOpenChange={(o) => !o && onClose()} title={t(`admin.exceptions.type.${x.type}`)} description={<>{x.short_code ? <span className="m-code">{x.short_code}</span> : t("admin.exceptions.noOrder")} · {x.store_name}</>} closeLabel={t("common.actions.close")}
      footer={step ? <>
        <Button variant="ghost" disabled={action.busy} onClick={() => { setStep(null); setApplying(null); }}>{t("common.actions.back")}</Button>
        <Button variant="primary" busy={action.busy} disabled={text.trim().length < 10} onClick={() => void send()}>{t(STEP_LABEL[step])}</Button>
      </> : undefined}>
      <div className="flex flex-col gap-6">
        {action.error ? <Banner tone="danger">{action.error}</Banner> : null}
        {result ? <Banner tone="info">{result}</Banner> : null}
        <p className="text-[17px] leading-relaxed text-ink">{t(`admin.exceptions.runbook.${x.type}`)}</p>
        {step || x.status === "RESOLVED" ? null : <SuggestionCard from={`/v1/admin/exceptions/${x.id}/suggestion`} version={x.version} onApply={(s) => { setApplying(s.id); setStep(s.apply); }} />}
        {step ? (
          <div className="flex flex-col gap-4">
            {step === "resolve" ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="resolution-code" className="text-sm font-medium text-ink">{t("admin.exceptions.code")}</label>
                <select id="resolution-code" value={code} onChange={(e) => setCode(CODES.find((c) => c === e.target.value) ?? "OTHER")} className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink">
                  {CODES.map((c) => <option key={c} value={c}>{t(`admin.exceptions.codes.${c}`)}</option>)}
                </select>
              </div>
            ) : null}
            <TextArea label={t(step === "resolve" ? "admin.exceptions.note" : "admin.reason.label")} hint={t("admin.reason.hint")} value={text} max={step === "resolve" ? 1000 : 500} onChange={setText} />
          </div>
        ) : mayAct ? (
          <div className="flex flex-wrap gap-2">
            {x.assigned_to_me ? null : <Button busy={action.busy} onClick={() => void post({ action: "assign", expected_version: x.version })}>{t("admin.exceptions.assign")}</Button>}
            {steps.map((s, i) => <Button key={s} variant={i === 0 ? "primary" : "secondary"} onClick={() => setStep(s)}>{t(STEP_LABEL[s])}</Button>)}
          </div>
        ) : x.resolution_code ? <p className="text-[15px] text-ink-muted">{t("admin.exceptions.resolvedAs", { code: closedAs(x.resolution_code, t) })}</p> : null}
        <section>
          <h3 className="text-sm font-medium text-ink">{t("admin.exceptions.facts")}</h3>
          {facts.length === 0 ? <p className="mt-1 text-sm text-ink-subtle">{t("admin.exceptions.noFacts")}</p> : (
            <dl className="mt-1 divide-y divide-line">
              {facts.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 py-2 text-sm"><dt className="m-code break-words text-ink-subtle">{k}</dt><dd className="m-code break-words text-ink">{String(v)}</dd></div>)}
            </dl>
          )}
        </section>
        {x.order_id ? <Link href={`/admin/orders/${x.order_id}`} className="inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{t("admin.exceptions.viewOrder")}</Link> : null}
      </div>
    </Sheet>
  );
}
