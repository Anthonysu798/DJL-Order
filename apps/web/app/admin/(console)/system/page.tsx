// /admin/system — every running instance, then the API process that answered, its machine and the database, right now
// (specs/09 §11a). OPS and ADMIN.
import type { SystemHealth } from "@maple/contracts";
import { SystemBoard } from "@/features/admin-system/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.system");

export default async function Page() {
  return <SystemBoard initial={await consoleGet<SystemHealth>("/v1/admin/system")} />;
}
