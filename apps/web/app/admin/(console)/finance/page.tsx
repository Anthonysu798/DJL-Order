// /admin/finance — what DJL Order earned per day, and where Stripe and our books disagree (09 §7). FINANCE and ADMIN.
import type { AdminFinance } from "@maple/contracts";
import { FinanceView } from "@/features/admin-finance/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("books.title");

export default async function Page() {
  const data = await consoleGet<AdminFinance>("/v1/admin/finance?days=30");
  return <FinanceView initial={data} />;
}
