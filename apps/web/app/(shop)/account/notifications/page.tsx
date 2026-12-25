// /account/notifications — what is sent about orders, and offers by email (off unless chosen); or the sign-in form.
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { NotificationsPane } from "@/features/account-prefs/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("alerts.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok && me.status === 401) return <AccountSignIn next="/account/notifications" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!me.ok) throw new Error("account could not be loaded"); // error.tsx offers a retry
  return <SettingsFrame current="notifications"><NotificationsPane email={me.data.email_masked} offers={me.data.marketing_email} /></SettingsFrame>;
}
