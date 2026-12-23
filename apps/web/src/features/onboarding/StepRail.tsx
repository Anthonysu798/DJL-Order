// Nine-step progress: a vertical checklist on wide screens, a compact bar + "Step n of 9" on phones.
"use client";
import type { OnboardingStatus, OnboardingStepKey } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cx, Icon, TickIcon } from "@maple/ui";
import { useEffect, useRef } from "react";

interface Props {
  readonly status: OnboardingStatus;
  readonly current: OnboardingStepKey;
  readonly onSelect: (k: OnboardingStepKey) => void;
}

export function StepRail({ status, current, onSelect }: Props) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  // Phones show the steps in one sideways row: keep the current one in view without moving the page itself.
  useEffect(() => {
    const row = list.current;
    const stop = row?.querySelector<HTMLElement>("[aria-current=step]");
    if (row && stop) row.scrollLeft += stop.getBoundingClientRect().left - row.getBoundingClientRect().left - 16;
  }, [current]);
  return (
    <nav aria-label={t("onboarding.title")} className="flex flex-col gap-4">
      <div>
        <div className="flex items-baseline justify-between text-sm"><span className="font-medium text-ink">{t("onboarding.progress", { percent: status.completion_percent })}</span></div>
        <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-success transition-[width] duration-300 ease-(--ease-out) motion-reduce:transition-none" style={{ width: `${status.completion_percent}%` }} />
        </div>
      </div>
      <ol ref={list} className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-0 lg:overflow-visible lg:pb-0">
        {status.steps.map((s) => {
          const active = s.key === current;
          const done = s.status === "DONE";
          return (
            <li key={s.key} className="group relative shrink-0">
              {/* The segment below each step turns green once the step is done. */}
              <span aria-hidden className={cx("absolute top-9 bottom-[-8px] left-[21.5px] hidden w-px lg:block lg:group-last:hidden", done ? "bg-success" : "bg-line")} />
              <button type="button" onClick={() => onSelect(s.key)} aria-current={active ? "step" : undefined} disabled={s.key === "account"}
                className={cx("flex min-h-11 w-full items-center gap-3 rounded-sm px-2.5 text-left text-[15px] whitespace-nowrap",
                  active ? "font-medium text-ink" : "text-ink-muted hover:bg-[color-mix(in_srgb,var(--m-ink)_5%,transparent)] hover:text-ink disabled:hover:bg-transparent")}>
                <span aria-hidden className={cx("relative z-[1] grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium m-tnum",
                  done ? "border-success bg-success text-on-accent" : active ? "border-accent bg-bg text-accent" : "border-line-strong bg-bg text-ink-subtle")}>
                  {done ? <Icon icon={TickIcon} size={14} /> : s.step}
                </span>
                <span className="min-w-0 flex-1 truncate">{t(`onboarding.step.${s.key}`)}</span>
                <span className="sr-only">{t(`onboarding.stepState.${done ? "done" : s.status === "PENDING_M3" ? "pending" : active ? "current" : "todo"}`)}</span>
                {s.status === "PENDING_M3" ? <span className="text-xs text-ink-subtle">{t("onboarding.stepState.pending")}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
