// Saved cards and help with an order: the same customer site, kept out of search engines (root layout).
import type { ReactNode } from "react";
import { readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { ShopFooter, ShopHeader } from "@/features/shop-shell/index.ts";

export default async function PayLayout({ children }: { children: ReactNode }) {
  const { locale, prefixed } = await readPreferences();
  return <div className="m-plain flex min-h-dvh flex-col"><ShopHeader /><div className="flex flex-1 flex-col">{children}</div><ShopFooter base={baseOf(locale, prefixed)} /></div>;
}
