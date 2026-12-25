// The way out of the console. The session ends on the server first (SEC-013): if that call fails, the person is still
// signed in, so the page stays where it is and says so.
"use client";
import { useT } from "@maple/i18n";
import { toast } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { clearRecords } from "../tablet-storage/index.ts";

export function useSignOut(): { readonly signOut: () => void; readonly leaving: boolean } {
  const t = useT();
  const router = useRouter();
  const [leaving, start] = useTransition();
  const signOut = () => start(async () => {
    try {
      await apiCall("POST", "/v1/auth/sign-out");
    } catch {
      // Any failure means the server may still hold the session: stay here and say so. The console's API answers
      // "not found" both to no session and to a stranger (no existence oracle), so there is nothing safe to infer from.
      toast({ tone: "danger", title: t("staffConsole.signOut.failed"), body: t("staffConsole.signOut.failedBody") });
      return;
    }
    await clearRecords().catch(() => undefined);
    router.replace("/sign-in");
    router.refresh();
  });
  return { signOut, leaving };
}
