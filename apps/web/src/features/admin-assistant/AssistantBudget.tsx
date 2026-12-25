// The month's tokens against the allowance (specs/09 §9): questions on this page and scheduled suggestions together.
// The mark on the bar is 80%, where every ADMIN is emailed once; at 100% the worker stops asking for suggestions.
"use client";
import type { AssistantBudget as Budget } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { Meter, Panel, StatusChip, type MeterTone, type Tone } from "@maple/ui";

const CHIP: Record<Budget["state"], Tone> = { OK: "success", WARNED: "warning", STOPPED: "danger" };
const BAR: Record<Budget["state"], MeterTone> = { OK: "neutral", WARNED: "warning", STOPPED: "danger" };

export function AssistantBudget({ budget }: { readonly budget: Budget }) {
  const t = useT();
  const locale = useLocale();
  const { state } = budget;
  return (
    <Panel title={t("assistantOps.budget.title")} actions={<StatusChip tone={CHIP[state]}>{t(`assistantOps.budget.state.${state}`)}</StatusChip>} bodyClassName="flex flex-col gap-3">
      <Meter label={t("assistantOps.budget.share", { percent: formatCount(budget.percent, locale) })} value={Math.min(budget.used_tokens, budget.budget_tokens)} max={budget.budget_tokens} tone={BAR[state]}
        display={t("assistantOps.budget.used", { used: formatCount(budget.used_tokens, locale), budget: formatCount(budget.budget_tokens, locale) })} />
      {state === "STOPPED" ? <p role="status" className="text-sm text-ink">{t("assistantOps.budget.stopped", { name: "OPS_ASSISTANT_MONTHLY_TOKENS" })}</p> : null}
      {state === "WARNED" ? <p role="status" className="text-sm text-ink">{t("assistantOps.budget.warned")}</p> : null}
      <p className="text-sm text-ink-muted">{t("assistantOps.budget.written", { quantity: budget.suggestions })} · {t("assistantOps.budget.dismissed", { quantity: budget.dismissed })}</p>
      <p className="text-sm text-ink-subtle">{t("assistantOps.budget.hint")}</p>
    </Panel>
  );
}
