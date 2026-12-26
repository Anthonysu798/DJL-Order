// Customer website (07 §4), in the redesigned frame: side rail, top bar, phone tabs (features/shop-shell). These pages
// may be found by search engines; everything else on this origin stays out of the index (root layout).
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { CustomerShell, type ShopCustomer } from "@/features/shop-shell/index.ts";

export const metadata: Metadata = { robots: { index: true, follow: true } };

/** Who is signed in, for the frame's account button. A visitor without a session costs no call; when the api does not
 * answer in time the frame asks again from the browser (`undefined`). */
async function signedIn(): Promise<ShopCustomer | null | undefined> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const me = await serverGet<AccountView>("/v1/me", { timeoutMs: 2500 }).catch(() => null);
  if (me?.ok) return { name: me.data.name, email_masked: me.data.email_masked };
  return me?.status === 401 ? null : undefined;
}

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const [{ locale, prefixed }, customer] = await Promise.all([readPreferences(), signedIn()]);
  return <CustomerShell customer={customer} base={baseOf(locale, prefixed)}>{children}</CustomerShell>;
}
