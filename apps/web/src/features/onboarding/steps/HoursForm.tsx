// Step 4 · Hours: the same weekly rows as /m/hours, starting from a sensible 11:00–21:00 week.
"use client";
import type { HoursStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { checkHours, copyDay, DayRow, weekdayKey, WEEKDAYS, windowsFor, type Weekly } from "../../hours-editor/index.ts";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

const DEFAULT_WEEK: Weekly[] = WEEKDAYS.map((d) => ({ weekday: d, opens_at: "11:00", closes_at: "21:00", service: "ALL" }));

export function HoursForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("hours", { weekly: DEFAULT_WEEK });
  const issues = checkHours({ weekly: f.weekly, overrides: [] });
  const bad = new Set(issues.flatMap((i) => ("weekday" in i ? [i.weekday] : [])));
  const setDay = (d: number, ws: Weekly[]) => set({ weekly: [...f.weekly.filter((w) => w.weekday !== d), ...ws.map((w) => ({ ...w, weekday: d }))] });
  const submit = () => {
    if (!status.store_id || issues.length > 0) return;
    const body: HoursStep = { store_id: status.store_id, expected_version: status.store_version ?? 0, weekly: f.weekly, overrides: [] };
    post("hours", body);
  };
  return (
    <StepFrame title={t("onboarding.step.hours")} intro={t("hours.weeklyHint")} busy={busy} error={error} notices={notices} onBack={onBack}
      canContinue={issues.length === 0} onSubmit={submit}>
      <ul className="divide-y divide-line border-y border-line">
        {WEEKDAYS.map((d) => (
          <DayRow key={d} weekday={d} windows={windowsFor(f.weekly, d)} invalid={bad.has(d)} disabled={busy}
            onChange={(ws) => setDay(d, ws)} onCopy={(to) => set({ weekly: copyDay(f.weekly, d, to === "all" ? [...WEEKDAYS] : [1, 2, 3, 4, 5]) })} />
        ))}
      </ul>
      {issues.map((i) => (
        <p key={JSON.stringify(i)} className="text-sm text-danger" role="alert">
          {i.code === "needOne" ? t("hours.errors.needOne") : "weekday" in i ? t(`hours.errors.${i.code}`, { day: t(weekdayKey(i.weekday)) }) : null}
        </p>
      ))}
    </StepFrame>
  );
}
