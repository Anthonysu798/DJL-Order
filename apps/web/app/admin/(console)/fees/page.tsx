// /admin/fees — DJL Order's fee per order and changes waiting for a second person (specs/09 §6).
import type { FeePolicies } from "@maple/contracts";
import { FeesView } from "@/features/admin-fees/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.fees.title");

export default async function Page() {
  const data = await consoleGet<FeePolicies>("/v1/admin/fee-policies");
  return <FeesView initial={data} />;
}
