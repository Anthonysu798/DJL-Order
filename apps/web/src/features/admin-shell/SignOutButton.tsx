// A plain way out for pages outside the console frame (the second sign-in step): nobody should be stuck signed in.
"use client";
import { useT } from "@maple/i18n";
import { Button, SignOutIcon } from "@maple/ui";
import { useSignOut } from "./useSignOut.ts";

export function SignOutButton() {
  const t = useT();
  const { signOut, leaving } = useSignOut();
  return <Button variant="ghost" size="sm" icon={SignOutIcon} busy={leaving} onClick={signOut}>{t("shell.account.signOut")}</Button>;
}
