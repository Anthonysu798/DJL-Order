// /m/hours (08 §7): weekly grid + special hours, saved together with the store's version (REVISION_CONFLICT safe).
"use client";
import type { HoursBody, StoreView } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, ClockIcon, Icon, PageBody, Panel } from "@maple/ui";
import { useMemo, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { DayRow } from "./DayRow.tsx";
import { SpecialHours } from "./SpecialHours.tsx";
import { checkHours, copyDay, sameHours, weekdayKey, WEEKDAYS, windowsFor, type HoursIssue, type Override, type Weekly } from "./hoursModel.ts";

const fromView = (v: StoreView) => ({ weekly: v.hours, overrides: v.overrides });

export function HoursEditor({ theme, todayLocal }: { readonly theme: "light" | "dark" | "system"; readonly todayLocal: string }) {
  const t = useT();
  const locale = useLocale();
  const { view, role, apply } = useStore();
  const [draft, setDraft] = useState<{ weekly: Weekly[]; overrides: Override[] }>(() => fromView(view));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const canEdit = role !== "STAFF";
  const issues = useMemo(() => checkHours(draft), [draft]);
  const dirty = !sameHours(draft, fromView(view));
  const dayName = (d: number) => t(weekdayKey(d));
  const badDays = new Set(issues.flatMap((i) => ("weekday" in i ? [i.weekday] : [])));
  const badDates = new Set(issues.flatMap((i) => ("date" in i ? [i.date] : [])));
  const message = (i: HoursIssue) =>
    i.code === "needOne" ? t("hours.errors.needOne")
      : "weekday" in i ? t(`hours.errors.${i.code}`, { day: dayName(i.weekday) }) : t(`hours.errors.${i.code}`, { date: i.date });

  const setDay = (d: number, ws: Weekly[]) => setDraft((h) => ({ ...h, weekly: [...h.weekly.filter((w) => w.weekday !== d), ...ws.map((w) => ({ ...w, weekday: d }))] }));
  const copy = (d: number, to: "all" | "weekdays") => setDraft((h) => ({ ...h, weekly: copyDay(h.weekly, d, to === "all" ? [...WEEKDAYS] : [1, 2, 3, 4, 5]) }));

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      const body: HoursBody = { expected_version: view.version, ...draft };
      const next = await apiCall<StoreView>("PUT", `/v1/merchant/stores/${view.id}/hours`, body);
      apply(next);
      setDraft(fromView(next));
      setNotice({ tone: "info", text: t("hours.saved") });
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : "INTERNAL";
      setNotice({ tone: "danger", text: code === "REVISION_CONFLICT" ? t("hours.errors.conflict") : t("shell.errors.actionFailed") });
    } finally {
      setSaving(false);
    }
  }

  const clock = (iso: string | null) => (iso ? formatClock(new Date(iso), locale, view.timezone) : "");
  const status = view.open_now ? t("hours.status.openNow", { time: clock(view.closes_at) })
    : view.next_open_at ? t("hours.status.closedNow", { time: clock(view.next_open_at) }) : t("hours.status.closedNoNext");

  return (
    <>
      <MerchantHeader title={t("hours.title")} theme={theme} />
      <PageBody>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-[15px] text-ink-muted"><Icon icon={ClockIcon} size={18} />{status} · {view.timezone}</p>
          {canEdit ? (
            <div className="flex items-center gap-2" role="status" aria-live="polite">
              {dirty ? <span className="text-sm text-ink-subtle">{t("hours.unsaved")}</span> : null}
              {dirty ? <Button variant="ghost" size="sm" disabled={saving} onClick={() => setDraft(fromView(view))}>{t("hours.discard")}</Button> : null}
              <Button variant="primary" busy={saving} disabled={!dirty || issues.length > 0} onClick={() => void save()}>{t("hours.save")}</Button>
            </div>
          ) : null}
        </div>
        {!canEdit ? <Banner tone="info">{t("shell.errors.roleNotAllowed")}</Banner> : null}
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        {issues.length > 0 && dirty ? (
          <ul className="flex flex-col gap-1 rounded-md bg-danger-wash px-4 py-3 text-[15px] text-danger">
            {issues.map((i) => <li key={JSON.stringify(i)} className="flex items-center gap-2"><Icon icon={AlertIcon} size={16} />{message(i)}</li>)}
          </ul>
        ) : null}
        <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] 2xl:items-start">
          <Panel title={t("hours.weekly")} description={t("hours.weeklyHint")} bodyClassName="p-0">
            <ul className="divide-y divide-line">
              {WEEKDAYS.map((d) => (
                <DayRow key={d} weekday={d} windows={windowsFor(draft.weekly, d)} invalid={badDays.has(d)} disabled={!canEdit || saving}
                  onChange={(ws) => setDay(d, ws)} onCopy={(to) => copy(d, to)} />
              ))}
            </ul>
          </Panel>
          <Panel title={t("hours.special")} description={t("hours.specialHint")} bodyClassName="p-0">
            <SpecialHours overrides={draft.overrides} today={todayLocal} invalidDates={badDates} disabled={!canEdit || saving}
              onChange={(overrides) => setDraft((h) => ({ ...h, overrides }))} />
            <p className="border-t border-line pt-3 text-sm text-ink-subtle">{t("hours.stat")}</p>
          </Panel>
        </div>
      </PageBody>
    </>
  );
}
