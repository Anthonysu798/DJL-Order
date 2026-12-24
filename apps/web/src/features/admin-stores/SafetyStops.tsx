// The open food-safety stops of a store (specs/09 §2, EC-244): what happened, the orders to look at, and the two steps by
// two people that lift each one. A second stop can be started while the first is open.
"use client";
import type { AdminStoreDetail, SafetyIncident, StartStopBody, StopAction } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { AffectedOrders, type Counts } from "./AffectedOrders.tsx";

type Step = StopAction["action"];
const WEEK_MS = 7 * 86_400_000;

function Stop({ stop, onStore, onStale }: { readonly stop: SafetyIncident; readonly onStore: (s: AdminStoreDetail) => void; readonly onStale: () => void }) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [counts, setCounts] = useState<Counts>(stop);
  const [step, setStep] = useState<Step | null>(null);
  const time = (iso: string) => formatScheduled(iso, locale, ADMIN_TIME_ZONE);
  const done = counts.reviewed >= counts.affected;
  const send = async (text: string) => {
    const body: StopAction = step === "clear" ? { action: "clear", note: text } : { action: "close", reason: text };
    onStore(await apiCall<AdminStoreDetail>("POST", `/v1/admin/stops/${stop.id}/actions`, body));
  };
  return (
    <li className="flex flex-col gap-4 py-5">
      <div className="flex flex-col gap-1">
        <h3 className="text-[15px] font-semibold text-ink">{t(`safety.staff.by.${stop.opened_by}`)} · <span className="m-tnum">{time(stop.opened_at)}</span></h3>
        <p className="text-[15px] break-words whitespace-pre-line text-ink">{stop.note}</p>
        <p className="m-tnum text-sm text-ink-muted">{t("safety.staff.since", { time: time(stop.orders_since) })} · {t("safety.staff.progress", { reviewed: counts.reviewed, affected: counts.affected })}</p>
      </div>
      <AffectedOrders stopId={stop.id} onCounts={setCounts} />
      {stop.cleared ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] break-words whitespace-pre-line text-ink">{t("safety.staff.cleared", { time: time(stop.cleared.at), note: stop.cleared.note })}</p>
          {stop.cleared.by_me ? <p className="text-sm text-ink-muted">{t("safety.staff.needSecond")}</p> : <Button variant="primary" disabled={!done} onClick={() => setStep("close")}>{t("safety.staff.close")}</Button>}
        </div>
      ) : <Button variant="primary" className="self-start" disabled={!done} onClick={() => setStep("clear")}>{t("safety.staff.clear")}</Button>}
      {step ? (
        <ConfirmSheet title={t(`safety.staff.${step}Title`)} effect={t(`safety.staff.${step}Effect`)} confirm={t(`safety.staff.${step}`)} ask="reason" max={step === "clear" ? 1000 : 500}
          action={action} onClose={() => setStep(null)} onConfirm={send} />
      ) : null}
    </li>
  );
}

export function SafetyStops({ store, onStore, onStale }: { readonly store: AdminStoreDetail; readonly onStore: (s: AdminStoreDetail) => void; readonly onStale: () => void }) {
  const t = useT();
  const action = useAdminAction(onStale);
  const [starting, setStarting] = useState(false);
  const start = async (note: string) => {
    const body: StartStopBody = { note, orders_since: new Date(Date.now() - WEEK_MS).toISOString() };
    onStore(await apiCall<AdminStoreDetail>("POST", `/v1/admin/stores/${store.id}/stops`, body));
  };
  return (
    <Panel title={t("safety.staff.title")} description={t(store.stops.length > 0 ? "safety.staff.body" : "safety.staff.stillStopped")} actions={<Button size="sm" onClick={() => setStarting(true)}>{t("safety.staff.another")}</Button>}>
      {store.stops.length > 0 ? <ul className="-my-5 divide-y divide-line">{store.stops.map((s) => <Stop key={s.id} stop={s} onStore={onStore} onStale={onStale} />)}</ul> : null}
      {starting ? (
        <ConfirmSheet title={t("safety.staff.startTitle")} effect={t("safety.staff.startEffect")} confirm={t("safety.stop.confirm")} danger ask="reason" max={1000} action={action} onClose={() => setStarting(false)} onConfirm={start} />
      ) : null}
    </Panel>
  );
}
