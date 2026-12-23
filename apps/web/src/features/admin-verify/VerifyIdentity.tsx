// Second sign-in step (ADM-001): set up a passkey or an authenticator once, then either opens the console session.
"use client";
import type { AdminMe, TotpSetup } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, PasskeyIcon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CodeForm, SignInAgain } from "../admin-actions/index.ts";
import { apiCall } from "../api/index.ts";
import { createPasskey, passkeyProblem, type PasskeyProblem } from "../passkeys/index.ts";
import { thisDevice } from "../store-devices/index.ts";

const NEW_CODE = { totp: true, passkeys: 0 } as const;
/** Four letters at a time: easier to copy by eye. */
const spaced = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

export function VerifyIdentity({ me }: { readonly me: Pick<AdminMe, "enrolled" | "totp" | "passkeys"> }) {
  const t = useT();
  const router = useRouter();
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [busy, setBusy] = useState<"passkey" | "code" | null>(null);
  const [problem, setProblem] = useState<PasskeyProblem | null>(null);
  const enter = () => { router.replace("/admin"); router.refresh(); };

  if (me.enrolled) return <div className="flex flex-col gap-6"><CodeForm onAccepted={enter} has={me} /><p className="text-sm text-ink-subtle">{t("admin.verify.lost")}</p></div>;
  if (setup) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2 rounded-md bg-sunken p-4">
          <p className="text-sm font-medium text-ink">{t("admin.verify.key")}</p>
          <p className="m-tnum font-display text-xl leading-relaxed font-medium break-words text-ink select-all" translate="no">{spaced(setup.secret)}</p>
          <p className="text-sm text-ink-subtle">{t("admin.verify.keyHint")}</p>
          <a href={setup.otpauth_uri} className="inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{t("admin.verify.open")}</a>
        </div>
        <CodeForm onAccepted={enter} has={NEW_CODE} />
      </div>
    );
  }
  const run = (what: "passkey" | "code", work: () => Promise<void>) => {
    setBusy(what);
    setProblem(null);
    work().catch((e: unknown) => setProblem(passkeyProblem(e))).finally(() => setBusy(null));
  };
  const makePasskey = () => run("passkey", async () => {
    await createPasskey({ options: "/v1/admin/mfa/passkeys/options", create: "/v1/admin/mfa/passkeys" }, thisDevice());
    enter();
  });
  const showKey = () => run("code", async () => setSetup(await apiCall<TotpSetup>("POST", "/v1/admin/mfa/totp")));
  if (problem === "stepUp") return <div className="flex flex-col gap-4"><p role="alert" className="text-[15px] text-danger">{t("admin.verify.again")}</p><SignInAgain /></div>;
  return (
    <div className="flex flex-col gap-4">
      {problem ? <p role="alert" className="text-[15px] text-danger">{t(problem === "last" ? "passkeys.problem.failed" : `passkeys.problem.${problem}`)}</p> : null}
      <Button variant="primary" size="lg" icon={PasskeyIcon} busy={busy === "passkey"} disabled={busy !== null} onClick={makePasskey}>{t("passkeys.create")}</Button>
      <Button size="lg" busy={busy === "code"} disabled={busy !== null} onClick={showKey}>{t("admin.verify.start")}</Button>
    </div>
  );
}
