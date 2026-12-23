// /admin/privacy — requests for a copy or for deletion (PRIV-004/005). ADMIN only.
import type { PrivacyRequests } from "@maple/contracts";
import { PrivacyView } from "@/features/admin-privacy/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.privacy.title");

export default async function Page() {
  const [{ theme }, data] = await Promise.all([readPreferences(), consoleGet<PrivacyRequests>("/v1/admin/privacy-requests")]);
  return <PrivacyView initial={data} theme={theme} />;
}
