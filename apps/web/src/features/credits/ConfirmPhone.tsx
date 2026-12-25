// The invited friend's mobile number, in two steps: the number, then the code we texted to it (EC-256).
"use client";
import type { FriendPhoneSent, MyInvite } from "@maple/contracts";
import { useLocale, useT, type MessageKey } from "@maple/i18n";
import { AlertCircleIcon, Icon, SmartPhone01Icon, toast } from "@maple/ui";
import { useId, useState, type FormEvent } from "react";
import { apiCall } from "../api/index.ts";
import { toE164 } from "../phone-number/index.ts";
import { KitField } from "../shop-kit/index.ts";
import { CodeBoxes } from "./CodeBoxes.tsx";
import { alreadyConfirmed, phoneProblem } from "./inviteProblem.ts";

export function ConfirmPhone({ onDone }: { readonly onDone: (invite: MyInvite) => void }) {
  const t = useT();
  const locale = useLocale();
  const noteId = useId();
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
  const off = busy || (sent !== null && code.length !== 6);
  return (
    <section className="wb-card wb-pad rise">
      <div className="cr-card-h"><span className="wb-ic" aria-hidden="true"><Icon icon={SmartPhone01Icon} className="i" /></span><h2 className="cr-ch">{t("growth.phone.title")}</h2></div>
      <p className="cr-sl">{t("growth.phone.lead")}</p>
      <form method="post" noValidate onSubmit={submit} className="cr-form">
        {sent ? (
          <div>
            <CodeBoxes value={code} onChange={(digits) => { setCode(digits); setError(null); }} label={t("auth.code.label")} describedBy={noteId} bad={error !== null} busy={busy} />
            <div className="wb-st" id={noteId}>
              {error ? <p className="no" role="alert"><Icon icon={AlertCircleIcon} className="i s" /><span>{t(error)}</span></p> : <p className="m">{t("growth.phone.codeHint", { last4: sent.phone.slice(-4) })}</p>}
            </div>
          </div>
        ) : (
          <KitField label={t("growth.phone.label")} error={error ? t(error) : null} type="tel" autoComplete="tel" inputMode="tel" value={number} onChange={(e) => { setNumber(e.target.value); setError(null); }} />
        )}
        <div className="wb-act">
          <button type="submit" className="btn k d press" disabled={off} aria-busy={busy}>{busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t(sent ? "growth.phone.confirm" : "growth.phone.send")}</button>
          {sent ? <button type="button" className="btn wb-ghost press" disabled={busy} onClick={() => void send(sent.phone)}>{t("auth.code.resend")}</button> : null}
          {sent ? <button type="button" className="btn wb-ghost press" disabled={busy} onClick={() => { setSent(null); setError(null); }}>{t("common.actions.cancel")}</button> : null}
        </div>
      </form>
    </section>
  );
}
