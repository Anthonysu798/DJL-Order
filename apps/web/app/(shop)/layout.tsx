// Customer website shell (07 §4): header with language and cart, footer. These pages may be found by search engines;
// everything else on this origin stays out of the index (root layout). One flat sheet (docs/DESIGN.md, "Customer site").
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShopFooter, ShopHeader } from "@/features/shop-shell/index.ts";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default function ShopLayout({ children }: { children: ReactNode }) {
  return <div className="m-plain flex min-h-dvh flex-col"><ShopHeader /><div className="flex flex-1 flex-col">{children}</div><ShopFooter /></div>;
}
