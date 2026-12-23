// /admin/stores?status= — review queue and stores by status (specs/09 §2).
import type { AdminStoreList } from "@maple/contracts";
import { STORE_TABS, StoreQueue } from "@/features/admin-stores/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.stores.title");

export default async function StoresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ theme }, params] = await Promise.all([readPreferences(), searchParams]);
  const tab = STORE_TABS.find((s) => s === params["status"]) ?? "READY_FOR_REVIEW";
  return <StoreQueue tab={tab} list={await consoleGet<AdminStoreList>(`/v1/admin/stores?status=${tab}`)} theme={theme} />;
}
