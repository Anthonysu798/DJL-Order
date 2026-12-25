// /o/[id] — live order tracking (07 UX-007), inside the customer frame (side rail, top bar, phone tabs). The capability
// is in the fragment (#t=), which only the browser sees, so the first answer is the frame with an empty page; quick-open
// turns the capability into a one-minute cookie for this page and loads it again with the order in it. After that the
// client sends the X-Tracking-Token header. A guest is welcome here: who is signed in only decides what the frame shows.
import type { AccountView } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { TrackingPage } from "@/features/order-tracking/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { firstOrder, QuickOpen } from "@/features/quick-open/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { CustomerShell, type ShopCustomer } from "@/features/shop-shell/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("track.title"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

/** Who is signed in, for the frame, as app/(shop)/layout.tsx works it out. Nobody (`null`) costs no call; when the api
 * does not answer in time the frame asks again from the browser (`undefined`). It never stops the page. */
async function signedIn(): Promise<ShopCustomer | null | undefined> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const me = await serverGet<AccountView>("/v1/me", { timeoutMs: 2500 }).catch(() => null);
  if (me?.ok) return { name: me.data.name, email_masked: me.data.email_masked };
  return me?.status === 401 ? null : undefined;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!UUID.test(id)) notFound();
  const [{ order, tried }, { locale, prefixed }, customer] = await Promise.all([firstOrder(id), readPreferences(), signedIn()]);
  return (
    <>
      {order || tried ? null : <QuickOpen />}
      <CustomerShell customer={customer} base={baseOf(locale, prefixed)}>
        <TrackingPage key={id} orderId={id} first={order} />
      </CustomerShell>
    </>
  );
}
