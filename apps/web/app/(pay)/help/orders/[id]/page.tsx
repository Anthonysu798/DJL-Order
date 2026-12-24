// /help/orders/[id] — report a problem with one order (07 UX-009). Assistants link here as `support_url` (06 §5.10).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderHelpPage } from "@/features/order-help/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const title = localizedTitle("track.issue.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), referrer: "no-referrer", robots: { index: false, follow: false } });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <OrderHelpPage orderId={id.toLowerCase()} />;
}
