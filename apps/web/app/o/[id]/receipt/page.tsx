// /o/[id]/receipt — the receipt of one order, in the customer frame (side rail, top bar, phone tabs). Same capability
// rules as /o/[id]: the token never reaches our server's URL, so the server only works out who is signed in for the frame;
// the receipt itself is asked for by the browser, with the link's token or the session.
import type { AccountView } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { ReceiptPage } from "@/features/order-tracking/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { CustomerShell, type ShopCustomer } from "@/features/shop-shell/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("receipt.title"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

/** Who is signed in, for the frame's account button, as app/(shop)/layout.tsx works it out: a guest with a link costs no
 * call, and when the api does not answer in time the frame asks again from the browser (`undefined`). */
async function signedIn(): Promise<ShopCustomer | null | undefined> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const me = await serverGet<AccountView>("/v1/me", { timeoutMs: 2500 }).catch(() => null);
  if (me?.ok) return { name: me.data.name, email_masked: me.data.email_masked };
  return me?.status === 401 ? null : undefined;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [{ locale, prefixed }, customer] = await Promise.all([readPreferences(), signedIn()]);
  return (
    <CustomerShell customer={customer} base={baseOf(locale, prefixed)}>
      <ReceiptPage orderId={id.toLowerCase()} />
    </CustomerShell>
  );
}
