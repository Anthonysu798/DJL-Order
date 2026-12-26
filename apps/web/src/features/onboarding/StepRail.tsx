// The way through setup: a road the car drives along as steps are finished, then the nine steps as a list. On a phone the
// list folds behind "Step n of 9", so nothing scrolls sideways.
"use client";
import type { OnboardingStatus, OnboardingStepKey } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ChevronDownIcon, cx, Icon, TickIcon } from "@maple/ui";
import { useId, useState, type CSSProperties } from "react";
import { Car } from "./pixel/Pixels.tsx";

interface Props {
  readonly status: OnboardingStatus;
  readonly current: OnboardingStepKey;
  readonly onSelect: (k: OnboardingStepKey) => void;
}

function Way({ percent }: { readonly percent: number }) {
  const at = Math.min(100, Math.max(0, percent)) / 100;
  return (
    <div aria-hidden className="ob-way" style={{ "--at": at } as CSSProperties}>
      <div className="ob-way-car"><Car who={0} /></div>
      <div className="ob-way-road"><div className="ob-way-done" style={{ width: `max(${percent}%, 10px)` }} /></div>
    </div>
  );
}

export function StepRail({ status, current, onSelect }: Props) {
  const t = useT();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const now = status.steps.find((s) => s.key === current);
  return (
    <nav aria-label={t("onboarding.title")} className="flex flex-col gap-4">
      <div>
        <Way percent={status.completion_percent} />
        <p className="mt-2 text-sm font-medium text-ink m-tnum">{t("onboarding.progress", { percent: status.completion_percent })}</p>
      </div>
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => { setOpen(!open); }}
        className="flex min-h-12 items-center justify-between gap-3 rounded-sm border border-line px-3.5 text-start text-[15px] text-ink lg:hidden">
        <span className="min-w-0"><span className="block text-[13px] text-ink-subtle m-tnum">{t("onboarding.stepOf", { n: now?.step ?? 1, total: status.steps.length })}</span>
          <span className="block truncate font-medium">{t(`onboarding.step.${current}`)}</span></span>
        <Icon icon={ChevronDownIcon} size={18} className={cx("shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <ol id={listId} className={cx("flex-col lg:flex", open ? "flex" : "hidden")}>
        {status.steps.map((s) => {
          const active = s.key === current;
          const done = s.status === "DONE";
          return (
            <li key={s.key}>
              <button type="button" onClick={() => { onSelect(s.key); setOpen(false); }} aria-current={active ? "step" : undefined} disabled={s.key === "account"}
                className={cx("flex min-h-11 w-full items-center gap-3 rounded-sm px-2.5 text-start text-[15px]",
                  active ? "bg-ink font-medium text-surface" : "text-ink-muted hover:bg-sunken hover:text-ink disabled:hover:bg-transparent disabled:hover:text-ink-muted")}>
                <span aria-hidden className={cx("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium m-tnum",
                  done ? "border-ink bg-ink text-surface" : active ? "border-[#ffd02e] bg-[#ffd02e] text-[#0c0b0a]" : "border-line-strong bg-surface text-ink-subtle",
                  done && active && "border-[#ffd02e] bg-[#ffd02e] text-[#0c0b0a]")}>
                  {done ? <Icon icon={TickIcon} size={14} strokeWidth={2.4} /> : s.step}
                </span>
                <span className="min-w-0 flex-1 truncate">{t(`onboarding.step.${s.key}`)}</span>
                <span className="sr-only">{t(`onboarding.stepState.${done ? "done" : s.status === "PENDING_M3" ? "pending" : active ? "current" : "todo"}`)}</span>
                {s.status === "PENDING_M3" ? <span className={cx("shrink-0 text-xs", active ? "text-surface/80" : "text-ink-subtle")}>{t("onboarding.stepState.pending")}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
