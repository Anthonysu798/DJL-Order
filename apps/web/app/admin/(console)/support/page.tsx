// /admin/support?view=&category= — reported problems (specs/09 §5).
import type { SupportCaseList } from "@maple/contracts";
import { SUPPORT_CATEGORIES, SUPPORT_VIEWS, SupportInbox } from "@/features/admin-support/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.support.title");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ theme }, params] = await Promise.all([readPreferences(), searchParams]);
  const view = SUPPORT_VIEWS.find((v) => v === params["view"]) ?? "ACTIVE";
  const category = SUPPORT_CATEGORIES.find((c) => c === params["category"]) ?? null;
  const q = new URLSearchParams({ view, ...(category ? { category } : {}) }).toString();
  return <SupportInbox view={view} category={category} list={await consoleGet<SupportCaseList>(`/v1/admin/support/cases?${q}`)} theme={theme} />;
}
