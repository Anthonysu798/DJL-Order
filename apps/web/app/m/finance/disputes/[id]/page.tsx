// /m/finance/disputes/[id] (04 §8): the record of one disputed order, to print for the bank. [id] is the order.
import { notFound } from "next/navigation";
import { DisputeRecordPage } from "@/features/merchant-payments/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const generateMetadata = localizedTitle("payments.finance.disputed.record");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { theme }] = await Promise.all([params, readPreferences()]);
  if (!UUID.test(id)) notFound();
  return <DisputeRecordPage orderId={id.toLowerCase()} theme={theme} />;
}
