// /admin/sessions — where you are signed in, and ending one session or all the others (09 §1, SEC-013). Every staff role.
import type { StaffSessionList } from "@maple/contracts";
import { SessionsView } from "@/features/admin-sessions/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.sessions");

export default async function Page() {
  return <SessionsView initial={await consoleGet<StaffSessionList>("/v1/admin/sessions")} />;
}
