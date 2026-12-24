// Connecting a courier company: what it means for the money first, then the values from the company's own page. The keys are
// checked with the company before anything is saved, and leave this form empty when it closes.
"use client";
import type { ConnectCourierBody, CourierCompany, StoreCouriers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Field, Sheet } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { courierProblem, type CourierProblem } from "./courierErrors.ts";
import { couriersApi } from "./couriersApi.ts";
import { ProblemNote } from "./ProblemNote.tsx";

type FieldName = "customerId" | "clientId" | "clientSecret" | "developerId" | "keyId" | "signingSecret";
const FIELDS: Readonly<Record<CourierCompany, readonly FieldName[]>> = {
  UBER_DIRECT: ["customerId", "clientId", "clientSecret"], DOORDASH_DRIVE: ["developerId", "keyId", "signingSecret"], MOCK: [],
};
const SECRET: ReadonlySet<FieldName> = new Set(["clientSecret", "signingSecret"]);
const TERMS = ["bill", "keep", "rise", "claim"] as const;
type Values = Readonly<Partial<Record<FieldName, string>>>;

export function bodyFrom(company: CourierCompany, v: Values): ConnectCourierBody {
  const of = (f: FieldName) => (v[f] ?? "").trim();
  if (company === "UBER_DIRECT") return { provider: company, customer_id: of("customerId"), client_id: of("clientId"), client_secret: of("clientSecret") };
  if (company === "DOORDASH_DRIVE") return { provider: company, developer_id: of("developerId"), key_id: of("keyId"), signing_secret: of("signingSecret") };
  return { provider: company };
}

export function ConnectCourier({ storeId, company, onClose, onConnected }: {
  readonly storeId: string; readonly company: CourierCompany; readonly onClose: () => void; readonly onConnected: (view: StoreCouriers) => void;
}) {
  const t = useT();
  const [values, setValues] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CourierProblem | null>(null);
  const fields = FIELDS[company];
  const ready = fields.every((f) => (values[f] ?? "").trim().length >= 3);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try { onConnected(await couriersApi.connect(storeId, bodyFrom(company, values))); } catch (err) { setProblem(courierProblem(err)); setBusy(false); }
  };
  const name = t(`couriers.company.${company}`);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("couriers.connect", { company: name })} description={t(`couriers.where.${company}`)} closeLabel={t("common.actions.close")}>
      <form className="flex flex-col gap-5" onSubmit={(e) => void submit(e)} noValidate>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] text-ink-muted">{TERMS.map((k) => <li key={k}>{t(`couriers.terms.${k}`)}</li>)}</ul>
        {fields.map((f, i) => (
          <Field key={f} label={<span lang="en">{t(`couriers.field.${f}`)}</span>} type={SECRET.has(f) ? "password" : "text"} autoComplete="off" spellCheck={false} autoCapitalize="none" autoFocus={i === 0}
            {...(SECRET.has(f) ? { hint: t("couriers.keysHint") } : {})} value={values[f] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))} />
        ))}
        <ProblemNote problem={problem} company={company} />
        <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!ready}>{t("couriers.connectNow")}</Button>
      </form>
    </Sheet>
  );
}
