// Merchant Today: the store's facts, then orders needing action, then the figures and their evidence;
// the line right now runs down the right-hand column (docs/DESIGN.md).
"use client";
import type { BoardResponse, TodayFigures } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Banner, PageBody } from "@maple/ui";
import { useOnline } from "../connectivity/index.ts";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { DisputeNotice, FeeNotice } from "../merchant-payments/index.ts";
import { BoardBanners, BoardSheets, defaultPrep, useLiveOrders, useTitleAlert } from "../order-board/index.ts";
import { weekdayName } from "./delta.ts";
import { KpiRow } from "./KpiRow.tsx";
import { NeedsYouNow } from "./NeedsYouNow.tsx";
import { StoreTodayStrip } from "./StoreTodayStrip.tsx";
import { TodayAside } from "./TodayAside.tsx";
import { TodayPanels } from "./TodayPanels.tsx";
import { useTodayFigures } from "./useTodayFigures.ts";

export interface TodayFacts { readonly todayLocal: string; readonly weekday: number; readonly soldOutCount: number | null; readonly draftChanges: number | null }
export interface TodayViewProps {
  readonly serverNowMs: number; readonly theme: "light" | "dark" | "system"; readonly facts: TodayFacts;
  readonly board: BoardResponse | null; readonly figures: TodayFigures | null;
}

export function TodayView({ serverNowMs, theme, facts, board, figures: initial }: TodayViewProps) {
  const t = useT();
  const locale = useLocale();
  const { store, view, role } = useStore();
  const online = useOnline();
  const live = useLiveOrders(view.id, board, serverNowMs);
  const figures = useTodayFigures(view.id, initial, live.feed.revision);
  const lastWeekDay = weekdayName(serverNowMs, locale, store.timeZone);
  const date = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: store.timeZone }).format(serverNowMs);
  const waiting = live.orders.filter((o) => o.status === "PLACED").length;
  useTitleAlert(waiting, t("board.notices.tabTitle", { count: waiting }));

  return (
    <>
      <MerchantHeader title={t("today.title")} subtitle={date} theme={theme} />
      <PageBody>
        <div aria-live="assertive" className="sr-only">{live.alert.announced.map((code) => t("board.notices.newOrder", { code })).join("\n")}</div>
        <BoardBanners connection={live.feed.connection} online={online} updatedAtMs={live.feed.updatedAtMs} timeZone={store.timeZone}
          soundPrompt={false} onEnableSound={live.alert.arm} notice={live.actions.notice} onDismiss={live.actions.dismiss} />
        <DisputeNotice />
        <FeeNotice />
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-14">
          <div className="flex min-w-0 flex-col gap-10">
            {/* Phones put waiting orders first; from tablet width the store facts lead. */}
            <div className="order-2 md:order-1"><StoreTodayStrip view={view} {...facts} /></div>
            <div className="order-1 md:order-2"><NeedsYouNow live={live} timeZone={store.timeZone} /></div>
            {figures ? (
              <>
                <section aria-label={t("today.figures")} className="order-3"><KpiRow figures={figures} lastWeekDay={lastWeekDay} /></section>
                <div className="order-4"><TodayPanels figures={figures} timeZone={store.timeZone} lastWeekDay={lastWeekDay} /></div>
              </>
            ) : <div className="order-3"><Banner tone="danger">{t("today.loadFailed")}</Banner></div>}
          </div>
          <TodayAside orders={live.orders} missed={live.feed.data?.missed_today ?? 0} figures={figures} lastWeekDay={lastWeekDay} />
        </div>
      </PageBody>
      <BoardSheets open={live.sheet} busyId={live.actions.busyId} nowMs={live.nowMs} timeZone={store.timeZone}
        initialPrep={defaultPrep(view.prep_time_minutes, view.busy.extra_minutes)} canOverride={role !== "STAFF"}
        run={live.actions.run} onOpen={live.setSheet} onVerified={live.feed.refresh} />
    </>
  );
}
