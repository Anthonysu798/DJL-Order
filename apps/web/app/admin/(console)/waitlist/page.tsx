// /admin/waitlist — who is waiting for DJL Order, by city (EC-003). OPS and ADMIN.
import type { WaitlistPlaces } from "@maple/contracts";
import { WaitlistView } from "@/features/admin-waitlist/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("waitlistConsole.title");

export default async function Page() {
  const [{ theme }, data] = await Promise.all([readPreferences(), consoleGet<WaitlistPlaces>("/v1/admin/waitlist")]);
  return <WaitlistView initial={data} theme={theme} />;
}
