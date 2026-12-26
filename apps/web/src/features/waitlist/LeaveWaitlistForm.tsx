// Off the waitlist, for every city and for restaurants at once (EC-003). The words are the same whether the address was
// on it, so this can't be used to find out.
"use client";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { KitField } from "../shop-kit/index.ts";
import { Failed, looksLikeEmail, SendButton, Sent } from "./WaitlistParts.tsx";

export function LeaveWaitlistForm() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"email" | "busy" | "failed" | null>(null);
  const [done, setDone] = useState(false);

  const send = async () => {
    if (!looksLikeEmail(email)) return setProblem("email");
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

  if (done) return <Sent title={t("waitlist.leave.doneTitle")} body={t("waitlist.leave.done")} />;
  return (
    <form noValidate method="post" className="wl-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {problem === "busy" ? <Failed>{t("waitlist.leave.busy")}</Failed> : problem === "failed" ? <Failed>{t("waitlist.problem.failed")}</Failed> : null}
      <KitField label={t("waitlist.email")} type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)}
        error={problem === "email" ? t("waitlist.problem.email") : undefined} />
      <SendButton busy={busy}>{t("waitlist.leave.submit")}</SendButton>
    </form>
  );
}
