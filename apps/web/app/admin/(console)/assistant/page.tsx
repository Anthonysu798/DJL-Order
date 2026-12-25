// /admin/assistant — ask about the network (specs/09 §9a) and see the month's token use (09 §9). ADMIN only: the API
// refuses every other role.
import type { AssistantBudget, AssistantStatus } from "@maple/contracts";
import { AssistantPage } from "@/features/admin-assistant/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.assistant");

export default async function Page() {
  const [status, budget] = await Promise.all([consoleGet<AssistantStatus>("/v1/admin/assistant"), consoleGet<AssistantBudget>("/v1/admin/assistant/budget")]);
  return <AssistantPage status={status} budget={budget} />;
}
