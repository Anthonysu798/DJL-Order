// /admin/switches — kill switches (specs/09 §3).
import type { CapabilityList } from "@maple/contracts";
import { SwitchBoard } from "@/features/admin-switches/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.switches.title");

export default async function SwitchesPage() {
  const { theme } = await readPreferences();
  return <SwitchBoard initial={await consoleGet<CapabilityList>("/v1/admin/capabilities")} theme={theme} />;
}
