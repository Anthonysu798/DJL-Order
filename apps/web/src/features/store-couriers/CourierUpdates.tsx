// Faster updates: the courier company calls us when something happens. Uber Direct gives a signing key to paste here; for
// DoorDash we make a password, shown once. Without this the same steps arrive a little later.
"use client";
import type { CourierAccount, StoreCouriers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Field, Sheet, toast } from "@maple/ui";
import { useState } from "react";
import { courierProblem, type CourierProblem } from "./courierErrors.ts";
import { couriersApi } from "./couriersApi.ts";
import { ProblemNote } from "./ProblemNote.tsx";

function CopyLine({ label, value, hint }: { readonly label: string; readonly value: string; readonly hint?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Field label={label} readOnly value={value} onFocus={(e) => e.target.select()} {...(hint ? { hint } : {})} />
      <Button className="self-start" onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined); }}>{t(copied ? "couriers.updates.copied" : "couriers.updates.copy")}</Button>
      <span className="sr-only" role="status">{copied ? t("couriers.updates.copied") : ""}</span>
    </div>
  );
}

export function CourierUpdates({ storeId, account, onClose, onSaved }: {
  readonly storeId: string; readonly account: CourierAccount; readonly onClose: () => void; readonly onSaved: (view: StoreCouriers) => void;
}) {
  const t = useT();
  const [key, setKey] = useState("");
  const [password, setPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CourierProblem | null>(null);
  const uber = account.provider === "UBER_DIRECT";
  const company = t(`couriers.company.${account.provider}`);
  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const set = await couriersApi.setUpdates(storeId, account.id, uber ? key.trim() : undefined);
      onSaved(set.couriers);
      toast({ tone: "success", title: t("couriers.updates.saved") });
      if (set.password) setPassword(set.password); else onClose();
    } catch (e) { setProblem(courierProblem(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={t("couriers.updates.title")} description={t(uber ? "couriers.updates.uber" : "couriers.updates.doordash")} closeLabel={t("common.actions.close")}
      footer={password ? <Button variant="primary" size="lg" onClick={onClose}>{t("couriers.updates.done")}</Button>
        : <Button variant="primary" size="lg" busy={busy} disabled={uber && key.trim().length < 3} onClick={() => void send()}>{t(uber ? "couriers.updates.save" : "couriers.updates.make")}</Button>}>
      <div className="flex flex-col gap-5">
        <CopyLine label={t("couriers.updates.address", { company })} value={account.updates.url} />
        {uber ? <Field label={t("couriers.updates.signingKey")} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /> : null}
        {password ? <CopyLine label={t("couriers.updates.password")} value={password} hint={t("couriers.updates.once")} /> : null}
        <ProblemNote problem={problem} company={account.provider} />
      </div>
    </Sheet>
  );
}
