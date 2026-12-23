// Adds an alert number in two steps: the number, then the code we texted to it (MRC-009). Only then do texts go there.
"use client";
import type { AlertPhoneCodeSent, AlertPhones } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { AddIcon, Button, Field } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { toE164 } from "../phone-number/index.ts";

function errorKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  switch (e.code) {
    case "OTP_INVALID": return e.details["reason"] === "EXPIRED" ? "auth.errors.expired" : "auth.errors.wrongCode";
    case "RATE_LIMITED": return "auth.errors.rateLimited";
    case "PROVIDER_UNAVAILABLE": return "onboarding.phone.unavailable";
    case "VALIDATION_FAILED": return e.details["reason"] === "ALREADY_ADDED" ? "settings.alerts.already" : "driver.list.errors.phone";
    default: return "shell.errors.actionFailed";
  }
}

export function AddAlertPhone({ base, onAdded }: { readonly base: `/v1/${string}`; readonly onAdded: (phones: AlertPhones["phones"], last4: string) => void }) {
  const t = useT();
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ readonly phone: string; readonly challenge: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(t(errorKey(e))); } finally { setBusy(false); }
  };
  const send = (phone: string) => run(async () => {
    const s = await apiCall<AlertPhoneCodeSent>("POST", base, { phone_e164: phone });
    setCode("");
    setSent({ phone, challenge: s.challenge_id });
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sent) {
      if (code.length !== 6) return;
      void run(async () => {
        const { phones } = await apiCall<AlertPhones>("POST", `${base}/confirm`, { phone_e164: sent.phone, challenge_id: sent.challenge, code });
        onAdded(phones, sent.phone.slice(-4));
        setSent(null);
        setNumber("");
      });
      return;
    }
    const phone = toE164(number);
    if (phone) void send(phone); else setError(t("driver.list.errors.phone"));
  };
  if (!sent) {
    return (
      <form className="flex flex-wrap items-start gap-3" onSubmit={submit} noValidate>
        <Field className="min-w-56 flex-1 sm:max-w-80" label={t("settings.alerts.label")} type="tel" autoComplete="tel" value={number} inputClassName="m-tnum" error={error}
          onChange={(e) => { setNumber(e.target.value); setError(null); }} />
        <Button type="submit" icon={AddIcon} busy={busy} className="mt-[26px]">{t("settings.alerts.add")}</Button>
      </form>
    );
  }
  return (
    <form className="flex flex-col gap-3 sm:max-w-96" onSubmit={submit} noValidate>
      <Field label={t("auth.code.label")} hint={t("settings.alerts.codeHint", { last4: sent.phone.slice(-4) })} error={error} inputMode="numeric" autoComplete="off" maxLength={6} autoFocus
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputClassName="m-tnum" />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={code.length !== 6}>{t("settings.alerts.check")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void send(sent.phone)}>{t("driver.list.resend")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => { setSent(null); setError(null); }}>{t("common.actions.cancel")}</Button>
      </div>
    </form>
  );
}
