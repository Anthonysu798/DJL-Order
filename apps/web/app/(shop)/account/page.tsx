// /account — orders, addresses, offers and data of the signed-in person, or the sign-in form.
import type { AccountAddresses, AccountOrders, AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountPage, AccountSignIn } from "@/features/account/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("account.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok && me.status === 401) return <AccountSignIn next="/account" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  const [orders, addresses] = await Promise.all([serverGet<AccountOrders>("/v1/me/orders"), serverGet<AccountAddresses>("/v1/me/addresses")]);
  if (!me.ok || !orders.ok || !addresses.ok) throw new Error("account could not be loaded"); // error.tsx offers a retry
  return <AccountPage me={me.data} orders={orders.data} addresses={addresses.data.addresses} />;
}
