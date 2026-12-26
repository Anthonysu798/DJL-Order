// /admin/growth — credits: this month's money, invitations to check, what we owe restaurants (specs/09 §6.1).
import type { AdminGrowth, ReferralFunnel } from "@maple/contracts";
import { GrowthView } from "@/features/admin-growth/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet, serverGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("growthConsole.title");

/** The funnel is read beside the page and may fail by itself: the page then opens without it and its section offers to try again. */
export default async function Page() {
  const [initial, funnel] = await Promise.all([consoleGet<AdminGrowth>("/v1/admin/growth"), serverGet<ReferralFunnel>("/v1/admin/growth/funnel?days=30").catch(() => null)]);
  return <GrowthView initial={initial} funnel={funnel?.ok ? funnel.data : null} />;
}
