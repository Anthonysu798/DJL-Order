// /admin/assistant — ask about the network (specs/09 §9a). ADMIN only: the API refuses every other role.
import type { AssistantStatus } from "@maple/contracts";
import { AssistantPage } from "@/features/admin-assistant/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.assistant");

export default async function Page() {
  return <AssistantPage status={await consoleGet<AssistantStatus>("/v1/admin/assistant")} />;
}
