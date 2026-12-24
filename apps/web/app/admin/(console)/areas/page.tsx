// /admin/areas — which provinces and cities are open (specs/09 §3.4). OPS and ADMIN.
import type { AreaList } from "@maple/contracts";
import { AreaBoard } from "@/features/admin-areas/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("areas.title");

export default async function AreasPage() {
  return <AreaBoard initial={await consoleGet<AreaList>("/v1/admin/areas")} />;
}
