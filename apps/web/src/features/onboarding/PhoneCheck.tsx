// Store phone check (specs/08 §3 step 3): text a code to the number saved on the store, then type it here. The number
// itself is not shown in full, and a wrong or old code says which it was.
"use client";
import type { OnboardingStatus, PhoneCodeSent } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { Button, CheckCircleIcon, Field, Icon } from "@maple/ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

function errorKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  if (e.code === "OTP_INVALID") return e.details["reason"] === "EXPIRED" ? "auth.errors.expired" : "auth.errors.wrongCode";
  if (e.code === "RATE_LIMITED") return "auth.errors.rateLimited";
  if (e.code === "PROVIDER_UNAVAILABLE") return "onboarding.phone.unavailable";
  return "shell.errors.actionFailed";
}

export function PhoneCheck({ storeId, verified, onStatus }: { readonly storeId: string; readonly verified: boolean; readonly onStatus: (s: OnboardingStatus) => void }) {
  const t = useT();
  const locale = useLocale();
  const [sent, setSent] = useState<PhoneCodeSent | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(t(errorKey(e))); } finally { setBusy(false); }
  }
  const send = () => run(async () => {
    setSent(await apiCall<PhoneCodeSent>("POST", "/v1/merchant/onboarding/phone/send", { store_id: storeId, locale }));
    setCode("");
  });
  const check = () => run(async () => {
    if (sent) onStatus(await apiCall<OnboardingStatus>("POST", "/v1/merchant/onboarding/phone/check", { store_id: storeId, challenge_id: sent.challenge_id, code }));
  });

  return (
    <section className="flex flex-col gap-3 border-t border-line pt-4">
      <div>
        <h3 className="text-[15px] font-semibold text-ink">{t("onboarding.phone.title")}</h3>
        <p className="mt-1 text-sm text-ink-muted">{t("onboarding.phone.body")}</p>
      </div>
      {verified ? (
        <p role="status" className="inline-flex items-center gap-2 text-[15px] font-medium text-success"><Icon icon={CheckCircleIcon} size={18} />{t("onboarding.phone.done")}</p>
      ) : sent ? (
        <div className="flex max-w-sm flex-col gap-3">
          <Field label={t("auth.code.label")} hint={t("onboarding.phone.sent", { last4: sent.phone_last4 })} error={error} name="phone-code" autoComplete="one-time-code"
            inputMode="numeric" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (code.length === 6) void check(); } }}
            inputClassName="m-tnum min-h-14 text-center text-2xl tracking-[0.4em]" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={busy} disabled={code.length !== 6} onClick={() => void check()}>{t("onboarding.phone.check")}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void send()}>{t("auth.code.resend")}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button className="self-start" busy={busy} onClick={() => void send()}>{t("onboarding.phone.send")}</Button>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        </div>
      )}
    </section>
  );
}
