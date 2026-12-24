// Saved cards and help with an order (docs/DESIGN.md, "Payment pages"): the same customer site on one flat sheet, with a plain bar on top.
import type { ReactNode } from "react";
import { ShopFooter, ShopHeader } from "@/features/shop-shell/index.ts";

export default function PayLayout({ children }: { children: ReactNode }) {
  return <div className="m-plain flex min-h-dvh flex-col"><ShopHeader plain /><div className="flex flex-1 flex-col">{children}</div><ShopFooter plain /></div>;
}
