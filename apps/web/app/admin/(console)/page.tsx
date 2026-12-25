// /admin — the overview: what waits for a person and how much is going on (specs/09 §11). Every staff role may read the
// live numbers; the queues a role may not read are simply left out.
import type { AdminStoreList, LiveNumbers, SupportCaseList } from "@maple/contracts";
import { Overview } from "@/features/admin-overview/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet, serverGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("staffConsole.nav.overview");

async function maybe<T>(path: `/v1/admin/${string}`): Promise<T | null> {
  const r = await serverGet<T>(path).catch(() => null);
  return r?.ok ? r.data : null;
}

export default async function Page() {
  const [live, review, liveStores, cases] = await Promise.all([
    consoleGet<LiveNumbers>("/v1/admin/live"), maybe<AdminStoreList>("/v1/admin/stores?status=READY_FOR_REVIEW"), maybe<AdminStoreList>("/v1/admin/stores?status=LIVE"),
    maybe<SupportCaseList>("/v1/admin/support/cases"),
  ]);
  const waiting = cases?.cases.filter((c) => c.needs_reply) ?? null;
  return <Overview initial={live} liveStores={liveStores?.stores.length ?? null}
    queued={{ review: review?.stores.length ?? null, reply: waiting?.length ?? null, urgent: waiting?.filter((c) => c.priority === "URGENT").length ?? 0 }} />;
}
