// The way out of the console. The session ends on the server first (SEC-013): if that call fails, the person is still
// signed in, so the page stays where it is and says so. Only a session that is already over counts as signed out.
"use client";
import { useT } from "@maple/i18n";
import { toast } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { clearRecords } from "../tablet-storage/index.ts";

export function useSignOut(): { readonly signOut: () => void; readonly leaving: boolean } {
  const t = useT();
  const router = useRouter();
  const [leaving, start] = useTransition();
  const signOut = () => start(async () => {
    try {
      await apiCall("POST", "/v1/auth/sign-out");
    } catch (e) {
      // A session that has already ended answers the write with a refusal of its own; ask once whether anyone is signed in.
      const over = (e instanceof ApiFailure && e.status === 401) || await apiCall("GET", "/v1/merchant/me").then(() => false, (p: unknown) => p instanceof ApiFailure && p.status === 401);
      if (!over) {
        toast({ tone: "danger", title: t("staffConsole.signOut.failed"), body: t("staffConsole.signOut.failedBody") });
        return;
      }
    }
    await clearRecords().catch(() => undefined);
    router.replace("/sign-in");
    router.refresh();
  });
  return { signOut, leaving };
}
