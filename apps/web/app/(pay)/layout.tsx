// Saved cards and help with an order: the same customer site, kept out of search engines (root layout).
import type { ReactNode } from "react";
import { ShopFooter, ShopHeader } from "@/features/shop-shell/index.ts";

export default function PayLayout({ children }: { children: ReactNode }) {
  return <div className="m-plain flex min-h-dvh flex-col"><ShopHeader /><div className="flex flex-1 flex-col">{children}</div><ShopFooter /></div>;
}
