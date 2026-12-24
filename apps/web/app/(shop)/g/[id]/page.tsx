// /g/[id] — a friend's page in a group order, opened from a link with its key in the fragment (03 CART-015).
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GroupPage } from "@/features/group-order/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("group.friend.metaTitle"), referrer: "no-referrer", robots: { index: false } };
}

export default async function Page({ params }: { readonly params: Promise<{ id: string }> }) {
  const id = (await params).id.toLowerCase();
  if (!UUID.test(id)) notFound();
  return <GroupPage key={id} id={id} />;
}
