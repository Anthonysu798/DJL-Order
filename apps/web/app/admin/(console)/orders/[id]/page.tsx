// /admin/orders/[id] — everything recorded about one order, no customer details (specs/09 §5).
import type { OrderTimeline } from "@maple/contracts";
import { OrderHistory } from "@/features/admin-exceptions/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.order.events");

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ theme }, { id }] = await Promise.all([readPreferences(), params]);
  return <OrderHistory order={await consoleGet<OrderTimeline>(`/v1/admin/orders/${encodeURIComponent(id)}/timeline`)} theme={theme} />;
}
