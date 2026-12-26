// Saved cards and help with an order: the same customer site and frame, kept out of search engines (root layout).
import type { AccountView } from "@maple/contracts";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { CustomerShell, type ShopCustomer } from "@/features/shop-shell/index.ts";

/** As in the (shop) layout: no session, no call; no answer in time, the frame asks from the browser. */
async function signedIn(): Promise<ShopCustomer | null | undefined> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const me = await serverGet<AccountView>("/v1/me", { timeoutMs: 2500 }).catch(() => null);
  if (me?.ok) return { name: me.data.name, email_masked: me.data.email_masked };
  return me?.status === 401 ? null : undefined;
}

export default async function PayLayout({ children }: { children: ReactNode }) {
  const [{ locale, prefixed }, customer] = await Promise.all([readPreferences(), signedIn()]);
  return <CustomerShell customer={customer} base={baseOf(locale, prefixed)}>{children}</CustomerShell>;
}
