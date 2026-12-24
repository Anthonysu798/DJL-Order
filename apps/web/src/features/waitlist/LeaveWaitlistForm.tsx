// Off the waitlist, for every city and for restaurants at once (EC-003). The words are the same whether the address was
// on it, so this can't be used to find out.
"use client";
import { useT } from "@maple/i18n";
import { Blank, Button, CheckCircleIcon, Field, Notice } from "@maple/ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

export function LeaveWaitlistForm() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"email" | "busy" | "failed" | null>(null);
  const [done, setDone] = useState(false);

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setProblem("email");
    setBusy(true);
    setProblem(null);
    try {
      await apiCall("POST", "/v1/waitlist/leave", { email: email.trim() });
      setDone(true);
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : null;
      setProblem(code === "RATE_LIMITED" ? "busy" : code === "VALIDATION_FAILED" ? "email" : "failed");
    }
    setBusy(false);
  };

  if (done) return <div role="status"><Blank icon={CheckCircleIcon} title={t("waitlist.leave.doneTitle")} body={t("waitlist.leave.done")} /></div>;
  return (
    <form noValidate method="post" className="flex max-w-[600px] flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {problem === "busy" ? <Notice tone="danger">{t("waitlist.leave.busy")}</Notice> : problem === "failed" ? <Notice tone="danger">{t("waitlist.problem.failed")}</Notice> : null}
      <Field label={t("waitlist.email")} type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)}
        error={problem === "email" ? t("waitlist.problem.email") : undefined} />
      <Button type="submit" variant="primary" size="lg" shape="key" busy={busy} className="w-fit">{t("waitlist.leave.submit")}</Button>
    </form>
  );
}
