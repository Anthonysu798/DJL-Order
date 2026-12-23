// /m/finance (04 §2): payments readiness and Stripe's payments, payouts and disputes for the selected store.
import { FinanceView } from "@/features/merchant-payments/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("shell.nav.finance");

export default async function Page() {
  const { theme } = await readPreferences();
  return <FinanceView theme={theme} />;
}
