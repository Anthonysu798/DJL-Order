// /admin/access — how staff sign in (09 §1). Everyone manages their own; ADMINs also see and reset the others.
import type { PasskeyList, StaffList } from "@maple/contracts";
import { AccessView } from "@/features/admin-access/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet, consoleMe } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("access.title");

export default async function Page() {
  const [{ theme }, me, mine] = await Promise.all([readPreferences(), consoleMe(), consoleGet<PasskeyList>("/v1/admin/passkeys")]);
  const staff = me.role === "ADMIN" ? (await consoleGet<StaffList>("/v1/admin/staff")).staff : null;
  return <AccessView me={me} passkeys={mine.passkeys} staff={staff} theme={theme} />;
}
