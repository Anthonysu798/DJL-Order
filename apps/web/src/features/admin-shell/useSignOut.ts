// The way out of the console. The session ends on the server (SEC-013); a failed call still leaves via the sign-in page.
"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { clearRecords } from "../tablet-storage/index.ts";

export function useSignOut(): { readonly signOut: () => void; readonly leaving: boolean } {
  const router = useRouter();
  const [leaving, start] = useTransition();
  const signOut = () => start(async () => {
    await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined);
    await clearRecords().catch(() => undefined);
    router.replace("/sign-in");
    router.refresh();
  });
  return { signOut, leaving };
}
