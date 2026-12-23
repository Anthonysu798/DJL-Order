// Console frame (specs/09 §1). Not signed in → sign-in; no staff role → 404, as if it did not exist; no second factor in
// this session → /admin/verify. The API checks all of this again on every call.
import type { AdminStoreList, ExceptionList, SupportCaseList } from "@maple/contracts";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminShell } from "@/features/admin-shell/index.ts";
import { consoleMe, serverGet } from "@/features/server-api/index.ts";

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const me = await consoleMe();
  if (!me.ready) redirect("/admin/verify");
  // Counts for the rail; a failed read shows no number rather than failing the page.
  const [stores, exceptions, cases] = await Promise.all([
    serverGet<AdminStoreList>("/v1/admin/stores?status=READY_FOR_REVIEW").catch(() => null), serverGet<ExceptionList>("/v1/admin/exceptions?status=OPEN").catch(() => null),
    serverGet<SupportCaseList>("/v1/admin/support/cases").catch(() => null),
  ]);
  const badges = { "/admin/stores": stores?.ok ? stores.data.stores.length : 0, "/admin/exceptions": exceptions?.ok ? exceptions.data.exceptions.length : 0,
    "/admin/support": cases?.ok ? cases.data.cases.filter((c) => c.needs_reply).length : 0 };
  return <AdminShell role={me.role} badges={badges}>{children}</AdminShell>;
}
