// /m/orders — the live order board (specs/08 §4), the most important merchant screen. Waiting orders first with
// their countdown, then the kitchen, then ready; today's done and missed orders one tab away.
"use client";
import type { BoardResponse, StoreStop } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, buttonVariants, EmptyState, Icon, PageBody, StoreIcon, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { ALL_STORES, defaultPrep, type BoardView } from "./boardModel.ts";
import { BoardSheets } from "./BoardSheets.tsx";
import { BoardBanners, BoardSummary, ShiftBanner, SoundToggle } from "./BoardStatus.tsx";
import { StoppedBanner } from "./StoppedBanner.tsx";
import { StopStoreButton } from "./StopStore.tsx";
import { HistoryList } from "./HistoryList.tsx";
import { LanesSkeleton, LiveLanes } from "./LiveLanes.tsx";
import { TillCancels } from "./TillCancels.tsx";
import { useHistory } from "./useHistory.ts";
import { useLiveOrders } from "./useLiveOrders.ts";
import { useMissedNotice } from "./useMissedNotice.ts";
import { useTitleAlert } from "./useTitleAlert.ts";

export interface OrderBoardProps {
  readonly initial: BoardResponse | null;
  readonly serverNowMs: number;
  /** Every store this person works at, instead of the one picked in the header (MRC-018). */
  readonly allStores?: boolean;
}

const VIEWS: readonly BoardView[] = ["live", "today", "missed"];

export function OrderBoard({ initial, serverNowMs, allStores = false }: OrderBoardProps) {
  const t = useT();
  const { view: store, stores: mine } = useStore();
  const scope = allStores ? ALL_STORES : store.id;
  const online = useOnline();
  const { stores, feed, actions, alert, shift, orders: live, nowMs, sheet, setSheet, openSheet } = useLiveOrders(store.id, initial, serverNowMs, scope);
  const [tab, setTab] = useState<BoardView>("live");
  const [stopped, setStopped] = useState<StoreStop | null>(null);
  const lost = useMissedNotice(feed.data?.missed_today);
  const waiting = live.filter((o) => o.status === "PLACED").length;
  useTitleAlert(waiting, t("board.notices.tabTitle", { count: waiting }));
  const history = useHistory(scope, tab === "live" ? null : tab, feed.revision);
  const at = sheet ? stores.get(sheet.order.store_id) : undefined;
  const tabs = VIEWS.map((v) => ({
    value: v, label: t(`board.views.${v}`),
    count: v === "live" ? live.length : v === "today" ? feed.data?.completed_today.count : feed.data?.missed_today,
  }));

  return (
    <>
      <MerchantHeader title={t("board.title")} />
      <PageBody>
        <div aria-live="assertive" className="sr-only">{alert.announced.map((code) => t("board.notices.newOrder", { code })).join("\n")}</div>
        <StoppedBanner started={stopped} />
        <BoardBanners connection={feed.connection} online={online} updatedAtMs={feed.updatedAtMs} timeZone={store.timezone}
          soundPrompt={shift.on && !alert.armed && !alert.muted} onEnableSound={alert.arm} />
        <ShiftBanner on={shift.on} onStart={() => { alert.arm(); shift.start(); }} />
        <TillCancels orders={feed.data?.cancel_at_till ?? []} storeName={allStores ? (id) => stores.get(id)?.name : undefined} onDone={feed.refresh} />
        {lost.missed > 0 ? (
          <Banner tone="danger" action={<Button size="sm" onClick={() => { lost.dismiss(); setTab("missed"); }}>{t("board.notices.seeMissed")}</Button>}>
            {t("board.notices.missed", { count: lost.missed })}
          </Banner>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BoardSummary data={feed.data} />
          <div className="flex flex-wrap items-center gap-2">
            {mine.length > 1 ? (
              <Link href={allStores ? "/m/orders" : "/m/orders?stores=all"} replace className={buttonVariants({ variant: "secondary" })}>
                <Icon icon={StoreIcon} size={18} />{allStores ? t("board.stores.one", { name: store.name }) : t("board.stores.all")}
              </Link>
            ) : null}
            {allStores ? null : <StopStoreButton onStopped={(s) => { setStopped(s); feed.refresh(); }} />}
            <SoundToggle muted={alert.muted} onToggle={alert.toggleMute} />
            {shift.on ? <Button variant="ghost" onClick={shift.end}>{t("board.shift.end")}</Button> : null}
          </div>
        </div>
        <ViewTabs tabs={tabs} value={tab} onValueChange={(v) => setTab(VIEWS.find((x) => x === v) ?? "live")} label={t("board.views.label")}>
          <ViewPanel value="live" className="pt-5 outline-none">
            {feed.data ? (
              <LiveLanes orders={live} nowMs={nowMs} stores={stores} showStore={allStores} busyId={actions.busyId} pending={actions.pending} pulse={alert.pulse}
                onOpen={openSheet} onRun={(order, action) => void actions.run(order, action)} />
            ) : feed.loadFailed ? (
              <EmptyState title={t("board.error.title")} body={t("board.error.body")} action={<Button onClick={feed.refresh}>{t("common.actions.retry")}</Button>} />
            ) : <LanesSkeleton />}
          </ViewPanel>
          {(["today", "missed"] as const).map((v) => (
            <ViewPanel key={v} value={v} className="pt-5 outline-none">
              {tab === v ? <HistoryList view={v} state={history.state} showStore={allStores} onRetry={history.retry} onRefund={(order) => openSheet(order, "refund")} /> : null}
            </ViewPanel>
          ))}
        </ViewTabs>
      </PageBody>
      <BoardSheets open={sheet} busyId={actions.busyId} nowMs={nowMs} timeZone={at?.timezone ?? store.timezone}
        initialPrep={defaultPrep(at?.prep_time_minutes ?? store.prep_time_minutes, at?.busy_extra_minutes ?? 0)} canOverride={at !== undefined && at.role !== "STAFF"}
        run={actions.run} onOpen={setSheet} onVerified={feed.refresh} />
    </>
  );
}
