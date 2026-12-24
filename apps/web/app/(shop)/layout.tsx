// Customer website shell (07 §4): header with language and cart, footer. These pages may be found by search engines;
// everything else on this origin stays out of the index (root layout).
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { PageMotion, ShopFooter, ShopHeader } from "@/features/shop-shell/index.ts";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const { locale, prefixed } = await readPreferences();
  return <div className="m-sky flex min-h-dvh flex-col"><ShopHeader /><PageMotion>{children}</PageMotion><ShopFooter base={baseOf(locale, prefixed)} /></div>;
}
