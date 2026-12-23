// /m/menu (specs/08 §6). MANAGER+ edit the draft; STAFF see the live menu and can only mark items sold out.
import type { AvailabilityList, DraftResponse, PublicMenuResponse } from "@maple/contracts";
import { currentStore } from "@/features/merchant-context/index.ts";
import { MenuEditor, menuFromPublic } from "@/features/menu-editor/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

export const generateMetadata = localizedTitle("shell.nav.menu");

export default async function Page({ searchParams }: { readonly searchParams: Promise<{ readonly import?: string | string[] }> }) {
  const [{ theme }, ctx, search] = await Promise.all([readPreferences(), currentStore("/m/menu"), searchParams]);
  if (ctx.kind !== "ready") return null;
  const base = `/v1/merchant/stores/${ctx.store.id}` as const;
  const canEdit = ctx.role !== "STAFF";
  const [draft, live, sold] = await Promise.all([
    canEdit ? serverGet<DraftResponse>(`${base}/menu/draft`) : Promise.resolve(null),
    serverGet<PublicMenuResponse>(`/v1/stores/${ctx.store.slug}/menu`),
    serverGet<AvailabilityList>(`${base}/availability`),
  ]);
  if (draft && !draft.ok) throw new Error(`menu draft read failed: ${draft.code}`);
  // Only items and options on the published menu can be 86'd; a store before its first publish has none.
  const liveKeys = live.ok ? [...live.data.categories.flatMap((c) => c.items), ...live.data.groups.flatMap((g) => g.options)].map((x) => x.stable_key) : [];
  return (
    <MenuEditor theme={theme} draft={draft?.ok ? draft.data : null} staffMenu={!canEdit && live.ok ? menuFromPublic(live.data) : null}
      soldOut={sold.ok ? sold.data.entries : []} liveKeys={liveKeys} startImport={search.import === "csv"} />
  );
}
