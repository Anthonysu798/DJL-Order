// /account/addresses — the signed-in person's saved addresses, a page of the account settings (07 UX-008). The list is
// the only thing here that waits, so the wait is inside this page (the settings frame with the list in outline) and not
// a loading.tsx: that would also cover /new and /[id], and an unknown id there must stay a real 404.
import type { AccountAddresses } from "@maple/contracts";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AccountSignIn, AddressEditor } from "@/features/account/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { AddressesSkeleton } from "@/features/address-form/index.ts";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("places.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

const signIn = () => <AccountSignIn next="/account/addresses" showDevMailbox={process.env.NODE_ENV !== "production"} />;

async function Saved() {
  const mine = await serverGet<AccountAddresses>("/v1/me/addresses");
  if (!mine.ok && mine.status === 401) return signIn(); // a session that ended since the cookie was set
  if (!mine.ok) throw new Error("addresses could not be loaded"); // error.tsx offers a retry
  return <SettingsFrame current="addresses"><AddressEditor saved={mine.data.addresses} closed /></SettingsFrame>;
}

export default async function Page() {
  // No session at all: the sign-in form at once, without the settings frame flashing first.
  if (!(await cookies()).has(SESSION_COOKIE)) return signIn();
  return <Suspense fallback={<SettingsFrame current="addresses"><AddressesSkeleton /></SettingsFrame>}><Saved /></Suspense>;
}
