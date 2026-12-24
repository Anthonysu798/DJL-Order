// The invited friend's mobile number, in two steps: the number, then the code we texted to it (EC-256).
"use client";
import type { FriendPhoneSent, MyInvite } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { Button, Field, Section, toast } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { apiCall } from "../api/index.ts";
import { toE164 } from "../phone-number/index.ts";
import { alreadyConfirmed, phoneProblem } from "./inviteProblem.ts";

export function ConfirmPhone({ onDone }: { readonly onDone: (invite: MyInvite) => void }) {
  const t = useT();
  const locale = useLocale();
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ readonly phone: string; readonly challenge: string } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    const readOn = async () => onDone(await apiCall<MyInvite>("GET", "/v1/me/invite"));
    try { await work().catch((e: unknown) => { if (alreadyConfirmed(e)) return readOn(); throw e; }); } catch (e) { setError(phoneProblem(e)); } finally { setBusy(false); }
  };
  const send = (phone: string) => run(async () => {
    const s = await apiCall<FriendPhoneSent>("POST", "/v1/me/invite/phone", { phone_e164: phone, locale });
    setCode("");
    setSent({ phone, challenge: s.challenge_id });
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!sent) {
      const phone = toE164(number);
      if (phone) void send(phone); else setError("growth.phone.problem.invalid");
      return;
    }
    if (code.length !== 6) return;
    void run(async () => {
      const invite = await apiCall<MyInvite>("POST", "/v1/me/invite/phone/confirm", { challenge_id: sent.challenge, phone_e164: sent.phone, code });
      toast({ tone: "success", title: t("growth.phone.done") });
      onDone(invite);
    });
  };
  return (
    <Section title={t("growth.phone.title")} description={t("growth.phone.lead")}>
      <form noValidate onSubmit={submit} className="flex max-w-[440px] flex-col gap-4">
        {sent ? (
          <Field label={t("auth.code.label")} hint={t("growth.phone.codeHint", { last4: sent.phone.slice(-4) })} error={error ? t(error) : null} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputClassName="m-tnum" />
        ) : (
          <Field label={t("growth.phone.label")} error={error ? t(error) : null} type="tel" autoComplete="tel" inputMode="tel" value={number} inputClassName="m-tnum" onChange={(e) => { setNumber(e.target.value); setError(null); }} />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="primary" shape="key" className="min-h-12" busy={busy} disabled={sent !== null && code.length !== 6}>{t(sent ? "growth.phone.confirm" : "growth.phone.send")}</Button>
          {sent ? <Button variant="ghost" shape="key" disabled={busy} onClick={() => void send(sent.phone)}>{t("auth.code.resend")}</Button> : null}
          {sent ? <Button variant="ghost" shape="key" disabled={busy} onClick={() => { setSent(null); setError(null); }}>{t("common.actions.cancel")}</Button> : null}
        </div>
      </form>
    </Section>
  );
}
