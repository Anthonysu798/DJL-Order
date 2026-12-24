// /admin/support/[id] — one case and its conversations (specs/09 §5).
import type { SupportCaseDetail } from "@maple/contracts";
import { SupportCase } from "@/features/admin-support/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.support.title");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SupportCase initial={await consoleGet<SupportCaseDetail>(`/v1/admin/support/cases/${encodeURIComponent(id)}`)} />;
}
