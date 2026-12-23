// /c/[id] — public checkout opened from a chat link (`#k=` one-time key in the fragment) or the web cart (03 §5).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutPage } from "@/features/checkout/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { firstReview, QuickOpen } from "@/features/quick-open/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  // No referrer leaves this page (the fragment never does, but keep outbound requests quiet too).
  return { title: getTranslator(locale)("checkout.title"), referrer: "no-referrer" };
}

interface Props { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function Page({ params, searchParams }: Props) {
  const id = (await params).id.toLowerCase();
  if (!UUID.test(id)) notFound();
  const first = await firstReview(id);
  // key: another checkout id is a fresh page (new link key, new state), not a re-render of this one.
  return (
    <>
      {first ? null : <QuickOpen />}
      <CheckoutPage key={id} checkoutId={id} first={first} paidReturn={(await searchParams)["paid"] === "1"} />
    </>
  );
}
