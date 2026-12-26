// /admin/assistant — ask about the network (specs/09 §9a) and see the month's token use (09 §9). ADMIN only: the API
// refuses every other role.
import type { AssistantBudget, AssistantStatus } from "@maple/contracts";
import { AssistantPage } from "@/features/admin-assistant/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet, serverGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.assistant");

/** The month's count is read beside the page and may fail by itself: the questions still work without it. */
export default async function Page() {
  const [status, budget] = await Promise.all([consoleGet<AssistantStatus>("/v1/admin/assistant"), serverGet<AssistantBudget>("/v1/admin/assistant/budget").catch(() => null)]);
  return <AssistantPage status={status} budget={budget?.ok ? budget.data : null} />;
}
