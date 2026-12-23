// /admin/stores/[id] — one store: facts, checks, decision (specs/09 §2).
import type { AdminStoreDetail } from "@maple/contracts";
import { StoreReview } from "@/features/admin-stores/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.stores.title");

export default async function StorePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ theme }, { id }] = await Promise.all([readPreferences(), params]);
  const store = await consoleGet<AdminStoreDetail>(`/v1/admin/stores/${encodeURIComponent(id)}`);
  return <StoreReview key={`${store.id}:${store.version}`} initial={store} theme={theme} />;
}
