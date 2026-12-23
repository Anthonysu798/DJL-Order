// /o/[id] — live order tracking (07 UX-007). The capability is in the fragment (#t=), which only the browser sees,
// so the first answer is the shell; quick-open turns the capability into a one-minute cookie for this page and loads it
// again with the order in it. After that the client sends the X-Tracking-Token header.
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrackingPage } from "@/features/order-tracking/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { firstOrder, QuickOpen } from "@/features/quick-open/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("track.title"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!UUID.test(id)) notFound();
  const { order, tried } = await firstOrder(id);
  return (
    <>
      {order || tried ? null : <QuickOpen />}
      <TrackingPage key={id} orderId={id} first={order} />
    </>
  );
}
