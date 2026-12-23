// /m — Today: the store, the orders waiting now, and the day's own figures (GET …/today).
import type { AvailabilityList, BoardResponse, DraftResponse, TodayFigures } from "@maple/contracts";
import type { Metadata } from "next";
import { getTranslator } from "@maple/i18n/server";
import { currentStore, storeLocalDay } from "@/features/merchant-context/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { NotLiveYet, TodayView } from "@/features/merchant-today/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("today.title") };
}

export default async function TodayPage() {
  const [{ theme }, ctx] = await Promise.all([readPreferences(), currentStore("/m")]);
  if (ctx.kind !== "ready") return null;
  if (ctx.store.status === "DRAFT" || ctx.store.status === "READY_FOR_REVIEW") {
    return <NotLiveYet inReview={ctx.store.status === "READY_FOR_REVIEW"} theme={theme} />;
  }
  const base = `/v1/merchant/stores/${ctx.store.id}` as const;
  // Each part stands alone: one late answer leaves its own place empty and never hides the waiting orders.
  const [board, figures, sold, draft] = await Promise.all([
    serverGet<BoardResponse>(`/v1/merchant/orders?${new URLSearchParams({ store_id: ctx.store.id, view: "live" }).toString()}`).catch(() => null),
    serverGet<TodayFigures>(`${base}/today`).catch(() => null),
    serverGet<AvailabilityList>(`${base}/availability`).catch(() => null),
    ctx.role === "STAFF" ? Promise.resolve(null) : serverGet<DraftResponse>(`${base}/menu/draft`).catch(() => null),
  ]);
  const now = new Date();
  const day = storeLocalDay(now, ctx.store.timezone);
  const facts = {
    todayLocal: day.date, weekday: day.weekday,
    soldOutCount: sold?.ok ? sold.data.entries.filter((e) => e.kind === "ITEM").length : null,
    draftChanges: draft?.ok ? draft.data.changes_count : null,
  };
  return <TodayView serverNowMs={now.getTime()} theme={theme} facts={facts} board={board?.ok ? board.data : null} figures={figures?.ok ? figures.data : null} />;
}
