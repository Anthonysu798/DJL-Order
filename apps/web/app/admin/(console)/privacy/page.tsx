// /admin/privacy — requests for a copy or for deletion (PRIV-004/005), and the incident register (10 §5). ADMIN only.
import type { Incidents, PrivacyRequests } from "@maple/contracts";
import { PrivacyView } from "@/features/admin-privacy/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.privacy.title");

export default async function Page() {
  const [data, incidents] = await Promise.all([consoleGet<PrivacyRequests>("/v1/admin/privacy-requests"), consoleGet<Incidents>("/v1/admin/incidents")]);
  return <PrivacyView initial={data} incidents={incidents} />;
}
