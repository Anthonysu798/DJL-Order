// /o/[id]/receipt — the receipt of one order. Same capability rules as /o/[id]: the token never reaches our server's URL.
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReceiptPage } from "@/features/order-tracking/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("track.receipt.title"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <ReceiptPage orderId={id.toLowerCase()} />;
}
