// /admin/exceptions?status= — orders that need a person (specs/09 §4).
import type { ExceptionList } from "@maple/contracts";
import { EXCEPTION_TABS, ExceptionQueue } from "@/features/admin-exceptions/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("admin.exceptions.title");

export default async function ExceptionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ theme }, params] = await Promise.all([readPreferences(), searchParams]);
  const tab = EXCEPTION_TABS.find((s) => s === params["status"]) ?? "OPEN";
  return <ExceptionQueue tab={tab} list={await consoleGet<ExceptionList>(`/v1/admin/exceptions?status=${tab}`)} theme={theme} />;
}
