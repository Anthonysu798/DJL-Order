// /admin/audit?action=&target=&actor=&before= — every staff change (specs/09 §1). ADMIN only.
import type { AuditPage } from "@maple/contracts";
import { auditFilters, AuditLog } from "@/features/admin-audit/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.audit.title");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ theme }, params] = await Promise.all([readPreferences(), searchParams]);
  const filters = auditFilters(params);
  const q = new URLSearchParams(Object.entries(filters)).toString();
  return <AuditLog key={q} page={await consoleGet<AuditPage>(`/v1/admin/audit?${q}`)} filters={filters} theme={theme} />;
}
