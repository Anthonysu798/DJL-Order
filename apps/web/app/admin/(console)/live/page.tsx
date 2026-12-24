// /admin/live — orders, deliveries and problems right now (specs/09 §11).
import type { LiveNumbers } from "@maple/contracts";
import { LiveBoard } from "@/features/admin-live/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { consoleGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("tools.live.title");

export default async function Page() {
  const data = await consoleGet<LiveNumbers>("/v1/admin/live");
  return <LiveBoard initial={data} />;
}
