// /account/orders — the signed-in person's orders: those on their way first, then the finished ones (07 UX-008), or the
// sign-in form. A list the server could not read still draws the page, which then offers to try again from the browser.
import type { AccountOrders } from "@maple/contracts";
import { FALLBACK_TIME_ZONE } from "@maple/i18n";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { OrdersPage } from "@/features/order-history/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("history.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  // A read that timed out or could not reach the api is not an answer: the page says so and offers to try again.
  const orders = await serverGet<AccountOrders>("/v1/me/orders").catch(() => null);
  if (orders && !orders.ok && orders.status === 401) return <AccountSignIn next="/account/orders" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  // The list has no time zone of each restaurant: times are stated in the default store zone, with its name beside them.
  return <OrdersPage first={orders?.ok ? orders.data : null} timeZone={FALLBACK_TIME_ZONE} />;
}
