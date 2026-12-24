// Somebody new, a restaurant owner or an invited friend: name first, then the same email → code flow with purpose SIGN_UP (08 §3 step 1).
"use client";
import { useT } from "@maple/i18n";
import { Button, Field } from "@maple/ui";
import { useState } from "react";
import { SignInForm, type SignUpNames } from "./SignInForm.tsx";

export function SignUpForm({ showDevMailbox, next = "/onboarding", customer = false }: { readonly showDevMailbox: boolean; readonly next?: string; readonly customer?: boolean }) {
  const t = useT();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [names, setNames] = useState<SignUpNames | null>(null);
  if (names) return <SignInForm next={next} customer={customer} showDevMailbox={showDevMailbox} signUp={names} />;
  const ok = first.trim().length > 0 && last.trim().length > 0;
  return (
    <form noValidate className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (ok) setNames({ first_name: first.trim(), last_name: last.trim() }); }}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("auth.signUp.firstName")} autoComplete="given-name" autoFocus maxLength={60} value={first} onChange={(e) => setFirst(e.target.value)} />
        <Field label={t("auth.signUp.lastName")} autoComplete="family-name" maxLength={60} value={last} onChange={(e) => setLast(e.target.value)} />
      </div>
      <Button type="submit" variant="primary" shape="key" className="min-h-12" disabled={!ok}>{t("auth.signUp.continue")}</Button>
    </form>
  );
}
