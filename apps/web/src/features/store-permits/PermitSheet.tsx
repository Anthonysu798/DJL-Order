// Number, issuer and last valid day of one document. No photo: our staff look the number up at the issuer.
"use client";
import type { HandInPermitBody, PermitKind, StorePermits } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Button, Field, Sheet, SheetFault } from "@maple/ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

function errorKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  if (e.details["reason"] === "PERMIT_WAITING") return "safety.permit.errors.waiting";
  if (e.code === "UNSAFE_TEXT") return "safety.permit.errors.unsafe";
  if (e.code === "ROLE_NOT_ALLOWED") return "safety.permit.ownerOnly";
  if (e.code !== "VALIDATION_FAILED") return "shell.errors.actionFailed";
  const fields = e.details["fields"];
  const past = Array.isArray(fields) && fields.some((f: unknown) => typeof f === "object" && f !== null && "code" in f && f.code === "past");
  return past ? "safety.permit.errors.past" : "safety.permit.errors.invalid";
}

export function PermitSheet({ kind, path, onClose, onSent }: {
  readonly kind: PermitKind; readonly path: `/v1/${string}`; readonly onClose: () => void; readonly onSent: (p: StorePermits) => void;
}) {
  const t = useT();
  const [number, setNumber] = useState("");
  const [issuer, setIssuer] = useState("");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = number.trim().length > 0 && issuer.trim().length > 1 && expires !== "";
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      onSent(await apiCall<StorePermits>("POST", path, { kind, number: number.trim(), issuer: issuer.trim(), expires_on: expires } satisfies HandInPermitBody));
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  };
  return (
    <Sheet open busy={busy} onOpenChange={(o) => !o && onClose()} title={t(`safety.permit.formTitle.${kind}`)} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" size="lg" busy={busy} disabled={!ready} aria-describedby={ready ? undefined : "permit-missing"} onClick={() => void send()}>{t("safety.permit.submit")}</Button>
      </>}>
      <div className="flex flex-col gap-5">
        {error ? <SheetFault>{error}</SheetFault> : null}
        <Field label={t("safety.permit.number")} maxLength={60} autoComplete="off" autoFocus value={number} inputClassName="m-tnum" onChange={(e) => setNumber(e.target.value)} />
        <Field label={t("safety.permit.issuer")} hint={t("safety.permit.issuerHint")} maxLength={120} autoComplete="off" value={issuer} onChange={(e) => setIssuer(e.target.value)} />
        <Field label={t("safety.permit.expires")} type="date" value={expires} inputClassName="m-tnum" onChange={(e) => setExpires(e.target.value)} />
        {ready ? null : <p id="permit-missing" className="text-sm text-ink">{t("safety.permit.fillAll")}</p>}
      </div>
    </Sheet>
  );
}
