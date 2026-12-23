// The second step, shared by sign-in and by changes that need a fresh proof (ADM-001): a passkey, an authenticator code, or
// whichever of the two this person has.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { Button, Field, PasskeyIcon, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { AdminMe } from "@maple/contracts";
import { ApiFailure, apiCall } from "../api/index.ts";
import { answerPasskey, passkeyProblem, type PasskeyProblem } from "../passkeys/index.ts";

type Problem = "wrong" | "locked" | "again" | "generic";
const problemOf = (e: unknown): Problem =>
  !(e instanceof ApiFailure) ? "generic" : e.code === "OTP_INVALID" ? "wrong" : e.code === "RATE_LIMITED" ? "locked" : e.code === "STEP_UP_REQUIRED" ? "again" : "generic";
const TEXT: Record<Problem, MessageKey> = { wrong: "admin.verify.wrong", locked: "admin.verify.locked", again: "admin.verify.again", generic: "shell.errors.actionFailed" };

function CodeEntry({ onAccepted, focus }: { readonly onAccepted: () => void; readonly focus: boolean }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [minutes, setMinutes] = useState(15);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await apiCall("POST", "/v1/admin/mfa/verify", { code });
      onAccepted();
    } catch (err) {
      setProblem(problemOf(err));
      const wait = err instanceof ApiFailure ? err.details?.["retry_after_s"] : null;
      if (typeof wait === "number") setMinutes(Math.max(1, Math.ceil(wait / 60)));
      setCode("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      <Field label={t("admin.verify.code")} hint={t("admin.verify.codeHint")} error={problem ? t(TEXT[problem], { minutes }) : null} name="totp" autoComplete="one-time-code" inputMode="numeric" maxLength={6} autoFocus={focus}
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputClassName="m-tnum min-h-14 text-center text-2xl tracking-[0.4em]" />
      {problem === "again" ? <SignInAgain /> : <Button type="submit" variant="primary" size="lg" busy={busy} disabled={code.length !== 6}>{t("admin.verify.submit")}</Button>}
    </form>
  );
}

function PasskeyEntry({ onAccepted }: { readonly onAccepted: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PasskeyProblem | null>(null);
  const go = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await answerPasskey({ options: "/v1/admin/mfa/passkeys/check-options", check: "/v1/admin/mfa/passkeys/check" });
      onAccepted();
    } catch (e) { setProblem(passkeyProblem(e)); }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-3">
      <Button variant="primary" size="lg" icon={PasskeyIcon} busy={busy} onClick={() => void go()}>{t("passkeys.use")}</Button>
      {problem ? <p role="alert" className="text-sm text-danger">{t(problem === "canceled" ? "passkeys.problem.canceled" : problem === "refused" ? "passkeys.problem.refused" : "passkeys.problem.failed")}</p> : null}
    </div>
  );
}

type Has = Pick<AdminMe, "totp" | "passkeys">;

/** `has` is what the person set up; left out, it is asked for. */
export function CodeForm({ onAccepted, has }: { readonly onAccepted: () => void; readonly has?: Has }) {
  const t = useT();
  const [found, setFound] = useState<Has | null>(has ?? null);
  useEffect(() => {
    if (!has) apiCall<AdminMe>("GET", "/v1/admin/me").then(setFound, () => setFound({ totp: true, passkeys: 0 }));
  }, [has]);
  if (!found) return <Skeleton className="h-14 w-full" />;
  if (found.passkeys === 0) return <CodeEntry onAccepted={onAccepted} focus />;
  return (
    <div className="flex flex-col gap-6">
      <PasskeyEntry onAccepted={onAccepted} />
      {found.totp ? <div className="flex flex-col gap-4 border-t border-line pt-6"><p className="text-sm text-ink-muted">{t("passkeys.orCode")}</p><CodeEntry onAccepted={onAccepted} focus={false} /></div> : null}
    </div>
  );
}

export function SignInAgain() {
  const t = useT();
  return (
    <Link href="/sign-in?next=/admin" className="inline-flex min-h-11 w-fit items-center rounded-sm border border-line bg-surface px-4 text-[15px] font-medium text-ink hover:border-line-strong">
      {t("admin.verify.signIn")}
    </Link>
  );
}
