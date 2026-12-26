// "For your security, sign in again": shown when the server answers that this change needs a sign-in of the last ten
// minutes (AGENTS §5). Signing out first makes the sign-in page ask for a new code instead of letting the old one through.
"use client";
import { useT } from "@maple/i18n";
import { Button, Sheet } from "@maple/ui";
import { useRouter } from "next/navigation";
import { ApiFailure, apiCall } from "../api/index.ts";

export const needsSignIn = (e: unknown): boolean => e instanceof ApiFailure && (e.code === "STEP_UP_REQUIRED" || e.code === "UNAUTHENTICATED");

export function SignInAgain({ next, onClose }: { readonly next: "/m/settings" | "/m/team"; readonly onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const go = async () => { await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined); router.replace(`/sign-in?next=${next}`); };
  return (
    <Sheet open side="center" onOpenChange={(o) => { if (!o) onClose(); }} title={t("pos.again.action")} description={t("couriers.errors.signIn")} closeLabel={t("common.actions.close")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.actions.cancel")}</Button><Button variant="primary" onClick={() => void go()}>{t("pos.again.action")}</Button></>}>{null}</Sheet>
  );
}
