// Step 1: the email a code is sent to. One field only: the code by email is the one way to sign in that exists.
// The answer is the same for an address with an account and one without, so this step never says which it is.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, ArrowRight01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useOnline } from "../connectivity/index.ts";
import { KitField } from "../shop-kit/index.ts";
import { cleanEmail, emailProblem } from "./signInFields.ts";
import { AgreeLine, FieldTick, nth, problemText } from "./signInLines.tsx";
import type { SignIn } from "./useSignIn.ts";

export function EmailStep({ signIn, base }: { readonly signIn: SignIn; readonly base: string }) {
  const t = useT();
  const online = useOnline();
  const { flow } = signIn;
  const [email, setEmail] = useState(flow.email);
  // The error waits until they left the field with something in it, or tried to go on.
  const [left, setLeft] = useState(false);
  const [tried, setTried] = useState(false);
  const problem = emailProblem(email);
  const shown = problem !== null && (tried || left);
  const off = problem !== null || flow.sending;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (flow.sending) return;
    if (problem) return setTried(true);
    signIn.send(email.trim());
  }
  // A disabled button does not submit on Enter, so Enter on an address that is not ready says why.
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || !problem) return;
    e.preventDefault();
    setTried(true);
  }

  return (
    <div className="csi">
      <h1 className="wb-h rise">{t("signin.heading")}</h1>
      <p className="wb-lead rise" style={nth(1)}>{t("signin.lead")}</p>
      <form method="post" className="csi-form rise" style={nth(2)} noValidate onSubmit={submit}>
        <KitField label={t("signin.email")} name="email" type="text" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder={t("signin.emailExample")} autoFocus={flow.email !== ""} readOnly={flow.sending} value={email}
          onChange={(e) => { setEmail(cleanEmail(e.target.value)); setTried(false); }} onBlur={() => { if (problem && email) setLeft(true); }} onKeyDown={onKey}
          error={shown && problem ? t(`signin.errors.${problem}`) : null} hint={t("signin.emailHint")} end={<FieldTick show={problem === null && !flow.sending} />} />
        <button type="submit" className="btn k d lg press wb-wide wb-go" disabled={off} aria-disabled={off} aria-busy={flow.sending}>
          {flow.sending ? <span className="wb-spin" aria-hidden="true" /> : null}
          {flow.sending ? t("signin.sending") : t("signin.submit")}
          {flow.sending ? null : <Icon icon={ArrowRight01Icon} className="i s" />}
        </button>
        <div className="wb-st">
          {flow.problem ? <p className="no" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{problemText(t, flow.problem, "signin.errors.generic")}</span></p>
            : online ? null : <p className="no" role="status"><Icon icon={AlertCircleIcon} className="i" /><span>{t("signin.offline")}</span></p>}
        </div>
      </form>
      <Link className="btn lg press wb-ghost wb-wide wb-skip rise" style={nth(3)} href={base || "/"}>{t("signin.browse")}</Link>
      <AgreeLine base={base} sentence="signin.agree" className="fine wb-terms rise" style={nth(4)} />
    </div>
  );
}
