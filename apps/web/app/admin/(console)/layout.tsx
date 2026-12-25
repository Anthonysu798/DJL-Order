// Console frame (specs/09 §1). Not signed in → sign-in; no staff role → 404, as if it did not exist; no second factor in
// this session → /admin/verify. The API checks all of this again on every call.
import type { AdminStoreList, BuildInfo, ExceptionList, SupportCaseList } from "@maple/contracts";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminShell, waitingFrom } from "@/features/admin-shell/index.ts";
import { consoleMe, serverGet } from "@/features/server-api/index.ts";

/** A failed read (or one this role may not make) shows no number rather than failing the page. */
async function queue<T>(path: `/v1/admin/${string}`): Promise<T | null> {
  const r = await serverGet<T>(path).catch(() => null);
  return r?.ok ? r.data : null;
}

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const me = await consoleMe();
  if (!me.ready) redirect("/admin/verify");
  const [stores, exceptions, cases, build] = await Promise.all([
    queue<AdminStoreList>("/v1/admin/stores?status=READY_FOR_REVIEW"), queue<ExceptionList>("/v1/admin/exceptions?status=OPEN"), queue<SupportCaseList>("/v1/admin/support/cases"),
    queue<BuildInfo>("/v1/admin/build"),
  ]);
  return <AdminShell role={me.role} waiting={waitingFrom({ stores, exceptions, cases })} build={build?.version ?? null}>{children}</AdminShell>;
}
