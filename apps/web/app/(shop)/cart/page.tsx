// /cart — this browser's cart (07 UX-005).
import type { Metadata } from "next";
import { localizedTitle } from "@/features/preferences/index.ts";
import { CartPage } from "@/features/shop-cart/index.ts";

const title = localizedTitle("shop.cart.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false } });

export default function Page() {
  return <CartPage />;
}
