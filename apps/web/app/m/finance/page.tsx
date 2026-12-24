// /m/finance (04 §2): payments readiness and Stripe's payments, payouts and disputes for the selected store.
import { FinanceView } from "@/features/merchant-payments/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("shell.nav.finance");

export default async function Page() {
  return <FinanceView />;
}
