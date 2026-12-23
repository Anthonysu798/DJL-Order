// "Use a passkey" beside the email form (SEC-014). Hidden where the browser has none.
"use client";
import { useT } from "@maple/i18n";
import { Button, PasskeyIcon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { answerPasskey, passkeyProblem, type PasskeyProblem } from "./passkeyApi.ts";

const never = () => () => undefined;
const supported = () => typeof window.PublicKeyCredential === "function";

export function PasskeySignIn({ next }: { readonly next: string }) {
  const t = useT();
  const router = useRouter();
  const shown = useSyncExternalStore(never, supported, () => true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PasskeyProblem | null>(null);
  if (!shown) return null;
  const go = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await answerPasskey({ options: "/v1/auth/passkey/options", check: "/v1/auth/passkey/verify" });
      router.replace(next);
      router.refresh();
    } catch (e) {
      setProblem(passkeyProblem(e));
      setBusy(false);
    }
  };
  return (
    <div className="mt-6 flex flex-col gap-3 border-t border-line pt-6">
      <Button size="lg" icon={PasskeyIcon} busy={busy} onClick={() => void go()}>{t("passkeys.signIn")}</Button>
      {problem ? <p role="alert" className="text-sm text-danger">{t(problem === "canceled" ? "passkeys.problem.none" : "passkeys.problem.refused")}</p> : null}
    </div>
  );
}
