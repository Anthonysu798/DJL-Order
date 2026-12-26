// /s/[slug] — a restaurant and its menu (07 UX-003). Rendered on the server so the menu is readable at once.
import type { PublicMenuResponse } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { StoreView } from "@/features/shop-store/index.ts";

const SLUG = /^[a-z0-9-]{1,80}$/;
interface Props { readonly params: Promise<{ slug: string }> }

const loadMenu = cache(async (slug: string): Promise<PublicMenuResponse> => {
  if (!SLUG.test(slug)) notFound();
  const r = await serverGet<PublicMenuResponse>(`/v1/stores/${slug}/menu`);
  if (r.ok) return r.data;
  if (r.status === 404 || r.status === 400) notFound();
  throw new Error(`store menu failed: ${r.code}`);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ store }, { locale }] = await Promise.all([loadMenu((await params).slug), readPreferences()]);
  return { title: store.name, description: getTranslator(locale)("shop.store.metaDescription", { store: store.name, city: store.city }) };
}

export default async function Page({ params }: Props) {
  // The order is the panel inside StoreView, or its own bar on a narrow screen, so the frame's "View cart" bar is not used here.
  return <StoreView menu={await loadMenu((await params).slug)} />;
}
