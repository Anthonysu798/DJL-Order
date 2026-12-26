// While /account/orders is being read: the list's own shape, as a skeleton.
import { OrdersSkeleton } from "@/features/order-history/index.ts";

export default function Loading() {
  return <OrdersSkeleton />;
}
