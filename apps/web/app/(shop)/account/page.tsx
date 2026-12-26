// /account — the Profile page of the account settings for the signed-in person, or the sign-in form. Orders, addresses
// and cards have pages of their own (/account/orders, /account/addresses, /account/payment-methods).
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountLoading, AccountPage, AccountSignIn } from "@/features/account/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("profile.frame.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

async function Profile() {
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok && me.status === 401) return <AccountSignIn next="/account" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!me.ok) throw new Error("account could not be loaded"); // error.tsx offers a retry
  return <AccountPage me={me.data} />;
}

// The skeleton is a boundary inside this page, not a loading.tsx: that file would also wrap the pages under /account/*,
// and a page behind it answers 200 before it knows, so their 404s and redirects would stop being real ones.
export default function Page() {
  return <Suspense fallback={<AccountLoading />}><Profile /></Suspense>;
}
