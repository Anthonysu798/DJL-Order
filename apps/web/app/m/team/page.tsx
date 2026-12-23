// /m/team (specs/08 §2, §7). Members list is MANAGER+ on the API; STAFF get the API's 404/403 as an empty notice.
import type { TeamResponse } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import { Banner, PageBody } from "@maple/ui";
import { currentStore } from "@/features/merchant-context/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { TeamPage } from "@/features/team/index.ts";

export const generateMetadata = localizedTitle("shell.nav.team");

export default async function Page() {
  const [{ theme, locale }, ctx] = await Promise.all([readPreferences(), currentStore("/m/team")]);
  if (ctx.kind !== "ready") return null;
  const team = await serverGet<TeamResponse>(`/v1/merchant/stores/${ctx.store.id}/members`);
  if (!team.ok) {
    if (team.status >= 500) throw new Error(`team read failed: ${team.code}`);
    return <PageBody><Banner tone="info">{getTranslator(locale)("shell.errors.roleNotAllowed")}</Banner></PageBody>;
  }
  return <TeamPage theme={theme} initial={team.data} meId={ctx.me.user.id} />;
}
