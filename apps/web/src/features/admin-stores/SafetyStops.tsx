// The open food-safety stops of a store (specs/09 §2, EC-244): what happened, the orders to look at, and the two steps by
// two people that lift each one. A second stop can be started while the first is open.
"use client";
import type { AdminStoreDetail, SafetyIncident, StartStopBody, StopAction } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, CodeDisplay, Icon, Panel } from "@maple/ui";
import Link from "next/link";
import { useRef, useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { AffectedOrders, type Counts } from "./AffectedOrders.tsx";

type Step = StopAction["action"];
/** Staff look at the last seven days; the server counts them. */
const HOURS_BACK = 7 * 24;

function Stop({ stop, onStore, onStale }: { readonly stop: SafetyIncident; readonly onStore: (s: AdminStoreDetail) => void; readonly onStale: () => void }) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [counts, setCounts] = useState<Counts>(stop);
  const [step, setStep] = useState<Step | null>(null);
  const time = (iso: string) => formatScheduled(iso, locale, ADMIN_TIME_ZONE);
  const done = counts.reviewed >= counts.affected && stop.waiting.length === 0;
  const why = done ? undefined : `stop-${stop.id}-why`;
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
      <AffectedOrders stopId={stop.id} onCounts={(c) => setCounts((old) => ({ affected: c.affected, reviewed: Math.max(old.reviewed, c.reviewed) }))} />
      {stop.waiting.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h4 className="text-[15px] font-medium text-ink">{t("safety.staff.waiting")}</h4>
          <p className="text-sm text-ink-muted">{t("safety.staff.waitingHint")}</p>
          <ul className="flex flex-wrap gap-x-5">
            {stop.waiting.map((o) => <li key={o.id}><Link href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:decoration-ink"><CodeDisplay code={o.short_code} size="sm" /></Link></li>)}
          </ul>
          <Link href="/admin/exceptions" className="inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{t("safety.staff.toItems")}</Link>
        </div>
      ) : null}
      {stop.cleared ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] break-words whitespace-pre-line text-ink">{t("safety.staff.cleared", { time: time(stop.cleared.at), note: stop.cleared.note })}</p>
          {stop.cleared.by_me ? <p className="text-sm text-ink-muted">{t("safety.staff.needSecond")}</p> : <Button variant="primary" disabled={!done} aria-describedby={why} onClick={() => setStep("close")}>{t("safety.staff.close")}</Button>}
        </div>
      ) : <Button variant="primary" className="self-start" disabled={!done} aria-describedby={why} onClick={() => setStep("clear")}>{t("safety.staff.clear")}</Button>}
      {why && !stop.cleared?.by_me ? <p id={why} className="-mt-2 text-sm text-ink-muted">{t("safety.staff.needAll")}</p> : null}
      {step ? (
        <ConfirmSheet title={t(`safety.staff.${step}Title`)} effect={t(`safety.staff.${step}Effect`)} confirm={t(`safety.staff.${step}`)} ask="reason" max={step === "clear" ? 1000 : 500}
          done={t(step === "clear" ? "safety.staff.didClear" : "safety.staff.didClose")} action={action} onClose={() => setStep(null)} onConfirm={send} />
      ) : null}
    </li>
  );
}

export function SafetyStops({ store, onStore, onStale }: { readonly store: AdminStoreDetail; readonly onStore: (s: AdminStoreDetail) => void; readonly onStale: () => void }) {
  const t = useT();
  const action = useAdminAction(onStale);
  const [starting, setStarting] = useState(false);
  const sent = useRef<{ readonly note: string; readonly key: string } | null>(null); // a second try after a lost answer is the same stop
  const start = async (note: string) => {
    if (sent.current?.note !== note) sent.current = { note, key: crypto.randomUUID() };
    const body: StartStopBody = { note, hours_back: HOURS_BACK };
    const next = await apiCall<AdminStoreDetail>("POST", `/v1/admin/stores/${store.id}/stops`, body, { "Idempotency-Key": sent.current.key });
    sent.current = null; // the next stop is a new one, also with the same words
    onStore(next);
  };
  return (
    <Panel title={t("safety.staff.title")} description={t(store.stops.length > 0 ? "safety.staff.body" : store.blockers.length > 0 ? "safety.staff.stillStopped" : "safety.staff.canReinstate")} actions={<Button size="sm" onClick={() => setStarting(true)}>{t("safety.staff.another")}</Button>}>
      {store.stops.length > 0 ? <ul className="-my-5 divide-y divide-line">{store.stops.map((s) => <Stop key={s.id} stop={s} onStore={onStore} onStale={onStale} />)}</ul> : null}
      {store.stops.length === 0 && store.blockers.length > 0 ? (
        <Banner tone="warning">
          <p className="font-medium">{t("safety.staff.blocked")}</p>
          <ul className="mt-1 flex flex-col gap-1">{store.blockers.map((b) => <li key={b} className="flex items-center gap-2"><Icon icon={AlertIcon} size={16} className="shrink-0" />{t(`onboarding.blocker.${b}`)}</li>)}</ul>
        </Banner>
      ) : null}
      {starting ? (
        <ConfirmSheet title={t("safety.staff.startTitle")} effect={t("safety.staff.startEffect")} confirm={t("safety.stop.confirm")} danger ask="reason" max={1000} done={t("safety.staff.didStart")} action={action} onClose={() => setStarting(false)} onConfirm={start} />
      ) : null}
    </Panel>
  );
}
