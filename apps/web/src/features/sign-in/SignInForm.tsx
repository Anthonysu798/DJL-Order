// Two-step passwordless sign-in (SEC-014): email → 6-digit code. The server answers the same way whether or
// not the email has an account (no enumeration), so this screen never says "no such account".
"use client";
import { useLocale, useT } from "@maple/i18n";
import { Banner, Button, Field } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

type Step = { kind: "email" } | { kind: "code"; challengeId: string; email: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function errorKey(e: unknown): "wrongCode" | "expired" | "rateLimited" | "generic" {
  if (!(e instanceof ApiFailure)) return "generic";
  if (e.code === "OTP_INVALID") return e.details["reason"] === "EXPIRED" ? "expired" : "wrongCode";
  if (e.code === "RATE_LIMITED") return "rateLimited";
  return "generic";
}

/** With `signUp`, the code also creates the account (08 §3 step 1); the server still answers alike for known emails. */
export interface SignUpNames { readonly first_name: string; readonly last_name: string }

export function SignInForm({ next, showDevMailbox, signUp, customer = false }: { readonly next: string; readonly showDevMailbox: boolean; readonly signUp?: SignUpNames; readonly customer?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode(address: string) {
    if (!EMAIL.test(address)) return setError(t("auth.errors.invalidEmail"));
    setBusy(true);
    setError(null);
    try {
      const r = await apiCall<{ challenge_id: string }>("POST", "/v1/auth/otp/start", { email: address, purpose: signUp ? "SIGN_UP" : "SIGN_IN", locale });
      setCode("");
      setStep({ kind: "code", challengeId: r.challenge_id, email: address });
    } catch (e) {
      setError(t(`auth.errors.${errorKey(e)}`));
    } finally {
      setBusy(false);
    }
  }

  async function verify(ev: FormEvent) {
    ev.preventDefault();
    if (step.kind !== "code") return;
    setBusy(true);
    setError(null);
    try {
      await apiCall("POST", "/v1/auth/otp/verify", { challenge_id: step.challengeId, code, surface: customer ? "CUSTOMER" : "MERCHANT", ...(signUp ? { sign_up: { email: step.email, ...signUp, locale } } : {}) });
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError(t(`auth.errors.${errorKey(e)}`));
      setBusy(false);
    }
  }

  if (step.kind === "email") {
    return (
      <form noValidate onSubmit={(e) => { e.preventDefault(); void requestCode(email.trim()); }} className="flex flex-col gap-5">
        <Field label={t(customer ? "account.signIn.email" : "auth.email.label")} hint={t(customer ? "account.signIn.emailHint" : "auth.email.hint")} error={error} type="email" name="email" autoComplete="email"
          inputMode="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" variant="primary" shape="key" className="min-h-12" busy={busy}>{t("auth.email.submit")}</Button>
        {showDevMailbox ? <p className="text-sm text-ink-subtle">{t("auth.devMailbox")}</p> : null}
      </form>
    );
  }
  return (
    <form noValidate onSubmit={(e) => void verify(e)} className="flex flex-col gap-5">
      <Field label={t("auth.code.label")} hint={t("auth.code.hint", { email: step.email })} error={error} name="code"
        autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]*" maxLength={6} autoFocus value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputClassName="m-tnum text-center text-2xl tracking-[0.4em] min-h-14" />
      <Button type="submit" variant="primary" shape="key" className="min-h-12" busy={busy} disabled={code.length !== 6}>{t("auth.code.submit")}</Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" flush="start" size="sm" disabled={busy} onClick={() => void requestCode(step.email)}>{t("auth.code.resend")}</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setError(null); setStep({ kind: "email" }); }}>{t("auth.code.changeEmail")}</Button>
      </div>
      {error && error === t("auth.errors.rateLimited") ? <Banner tone="warning">{error}</Banner> : null}
    </form>
  );
}
