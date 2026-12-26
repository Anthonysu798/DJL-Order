// Step 2: the six digits from the email. One real input lies over six drawn boxes (the kit's .wb-otp), so typing,
// pasting and the keyboard's own "code from your mail" all work. Six digits are checked at once.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, ArrowLeft01Icon, Icon, Mail01Icon, Tick02Icon } from "@maple/ui";
import { useEffect, useId, useRef, type ClipboardEvent, type ReactNode } from "react";
import { useNow } from "../clock/index.ts";
import { CODE_LENGTH, codeDigits, RESEND_WAIT_S, triesLeft, waitClock } from "./signInFields.ts";
import { codeOpen, type Flow } from "./signInFlow.ts";
import { lineWith, nth, problemText } from "./signInLines.tsx";
import type { SignIn } from "./useSignIn.ts";

const LOOK: Readonly<Record<Flow["status"], string>> = { idle: "", checking: " busy", ok: " ok", bad: " bad fx", expired: " lock" };

function Boxes({ flow }: { readonly flow: Flow }) {
  const open = codeOpen(flow);
  const box = (i: number) => {
    const look = `wb-box${open && i === flow.code.length ? " cur" : ""}${flow.grew && i === flow.code.length - 1 ? " new" : ""}`;
    return <span key={i} className={look}><b>{flow.code.charAt(i)}</b><i /></span>;
  };
  return <div className="wb-otp-b" aria-hidden="true">{[0, 1, 2].map(box)}<span className="wb-dash" />{[3, 4, 5].map(box)}</div>;
}

/** The one line under the boxes: what is happening to the code, or what went wrong. */
function CodeStatus({ signIn }: { readonly signIn: SignIn }): ReactNode {
  const t = useT();
  const { flow } = signIn;
  const bad = (text: ReactNode) => <p className="no" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{text}</span></p>;
  if (flow.status === "checking") return <p role="status"><span className="wb-spin" aria-hidden="true" />{t("verify.checking")}</p>;
  if (flow.status === "ok") return <p className="ok" role="status"><Icon icon={Tick02Icon} className="i" />{t("verify.confirmed")}</p>;
  if (flow.sending) return <p role="status"><span className="wb-spin" aria-hidden="true" />{t("verify.resending")}</p>;
  if (flow.problem) {
    // Six digits still in the boxes: the check itself did not get through, so it can be tried again as it is.
    const unchecked = flow.code.length === CODE_LENGTH;
    return bad(<>{problemText(t, flow.problem, unchecked ? "verify.errors.generic" : "signin.errors.generic")}{unchecked ? <> <button type="button" className="wb-lk" onClick={signIn.retry}>{t("verify.tryAgain")}</button></> : null}</>);
  }
  if (flow.status === "expired") return bad(t("verify.expired"));
  if (flow.status === "bad") {
    const left = triesLeft(flow.wrong);
    return bad(left === null ? t("verify.wrong") : `${t("verify.wrong")} ${t("verify.triesLeft", { count: left })}`);
  }
  return flow.resent ? <p className="ok" role="status"><Icon icon={Tick02Icon} className="i" />{t("verify.resent")}</p> : null;
}

export function CodeStep({ signIn, showDevMailbox }: { readonly signIn: SignIn; readonly showDevMailbox: boolean }) {
  const t = useT();
  const { flow } = signIn;
  const statusId = useId();
  const input = useRef<HTMLInputElement>(null);
  const now = useNow(flow.sentAt);
  const wait = Math.min(RESEND_WAIT_S, Math.max(0, RESEND_WAIT_S - Math.floor((now - flow.sentAt) / 1000)));
  const expired = flow.status === "expired";
  const resendOff = wait > 0 || flow.sending || flow.status === "checking" || flow.status === "ok";
  const resend = () => { if (!resendOff || expired) signIn.send(flow.email); };
  // A new code (and the first one) puts the cursor in the boxes.
  useEffect(() => { input.current?.focus(); }, [flow.sentAt]);

  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const digits = codeDigits(e.clipboardData.getData("text"));
    if (!digits) return;
    e.preventDefault();
    signIn.enter(digits);
  }

  return (
    <div className="csi">
      <button type="button" className="wb-back rise" onClick={signIn.back}><Icon icon={ArrowLeft01Icon} className="i s" />{t("verify.back")}</button>
      <h1 className="wb-h rise">{t("verify.heading")}</h1>
      <p className="wb-lead rise" style={nth(1)}>
        {lineWith((marks) => t("verify.lead", marks), { email: <b>{flow.email}</b> })}{" "}
        <button type="button" className="wb-lk" onClick={signIn.back}>{t("verify.change")}</button>
      </p>
      <div className={`wb-otp wb-code rise${LOOK[flow.status]}`} style={nth(2)}>
        <input ref={input} className="wb-otp-in" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={CODE_LENGTH} aria-label={t("verify.codeLabel")}
          aria-describedby={statusId} aria-invalid={flow.status === "bad" || undefined} value={flow.code} disabled={expired} readOnly={!codeOpen(flow)}
          onChange={(e) => signIn.enter(e.target.value)} onPaste={paste} />
        <Boxes flow={flow} />
      </div>
      <div className="wb-st" id={statusId}><CodeStatus signIn={signIn} /></div>
      {expired ? (
        <div className="wb-alt">
          <h2>{t("verify.again.title")}</h2>
          <button type="button" className="btn w lg press wb-wide" onClick={resend} disabled={flow.sending} aria-busy={flow.sending}><Icon icon={Mail01Icon} className="i" />{t("verify.again.send")}</button>
        </div>
      ) : (
        <p className="wb-re rise" style={nth(3)}>
          {t("verify.noCode")}{" "}
          <button type="button" className="wb-lk" disabled={resendOff} aria-disabled={resendOff} onClick={resend}>{t("verify.resend")}</button>
          {wait > 0 ? <span className="t" aria-live="off">{t("verify.resendIn", { time: waitClock(wait) })}</span> : null}
        </p>
      )}
      {showDevMailbox ? <p className="wb-dev">{t("auth.devMailbox")}</p> : null}
    </div>
  );
}
