// /account/security — how the signed-in person signs in, and signing out of this browser; or the sign-in form.
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { SecurityPane } from "@/features/account-prefs/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("security.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok && me.status === 401) return <AccountSignIn next="/account/security" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!me.ok) throw new Error("account could not be loaded"); // error.tsx offers a retry
  return <SettingsFrame current="security"><SecurityPane email={me.data.email_masked} /></SettingsFrame>;
}
