// /admin/growth — credits: this month's money, invitations to check, what we owe restaurants (specs/09 §6.1).
import type { AdminGrowth } from "@maple/contracts";
import { GrowthView } from "@/features/admin-growth/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("growthConsole.title");

export default async function Page() {
  return <GrowthView initial={await consoleGet<AdminGrowth>("/v1/admin/growth")} />;
}
