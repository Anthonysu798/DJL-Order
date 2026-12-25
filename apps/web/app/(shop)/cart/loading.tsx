// /cart while the page is on its way: the same shape, shimmering.
import { CartSkeleton } from "@/features/shop-cart/index.ts";

export default function Loading() {
  return <main id="main" className="main"><div className="bag-pg"><CartSkeleton /></div></main>;
}
