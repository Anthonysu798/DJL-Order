// Name, limit and time: to start a group order, and later to change it.
"use client";
import type { HostedGroup, StartGroupBody } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Button, Field, Notice, Sheet } from "@maple/ui";
import { useId, useState, type FormEvent } from "react";
import { centsToInput, parsePriceToCents } from "../price-input/index.ts";
import { isNameProblem } from "./groupProblem.ts";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

const MINUTES = [30, 60, 120, 180, 300] as const;
const USUAL = 60;
const [LIMIT_MIN, LIMIT_MAX] = [100, 50_000];

/** Empty = no limit; undefined = not an amount we can use. */
export function limitOf(typed: string): number | null | undefined {
  if (typed.trim() === "") return null;
  const cents = parsePriceToCents(typed);
  return cents !== null && cents >= LIMIT_MIN && cents <= LIMIT_MAX ? cents : undefined;
}

interface Props { readonly flow: HostedGroupFlow; /** Set = change this group. */ readonly group: HostedGroup | null; readonly onClose: () => void }

export function GroupForm({ flow, group, onClose }: Props) {
  const t = useT();
  const locale = useLocale();
  const [formId, timeId] = [useId(), useId()];
  const [name, setName] = useState(group?.organizer_name ?? "");
  const [limit, setLimit] = useState(centsToInput(group?.limit_cents ?? null, locale));
  const [minutes, setMinutes] = useState(group ? 0 : USUAL); // 0: leave the time alone
  const [badLimit, setBadLimit] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const limit_cents = limitOf(limit);
    setBadLimit(limit_cents === undefined);
    if (limit_cents === undefined) return;
    const body: StartGroupBody = { organizer_name: name.trim(), limit_cents, closes_in_minutes: minutes || USUAL };
    const ok = await (group ? flow.update({ organizer_name: body.organizer_name, limit_cents, ...(minutes ? { closes_in_minutes: minutes } : {}) }) : flow.start(body));
    if (ok) onClose();
  };
  const problem = flow.problem;
  return (
    <Sheet open plain side="center" onOpenChange={(open) => { if (!open) onClose(); }} title={t(group ? "group.host.settingsTitle" : "group.host.formTitle")} description={t("group.host.formLead")} closeLabel={t("group.host.close")}
      footer={<Button type="submit" form={formId} variant="primary" size="lg" shape="key" className="w-full" busy={flow.busy}>{t(group ? "group.host.save" : "group.host.create")}</Button>}>
      <form id={formId} onSubmit={(e) => void send(e)} className="flex flex-col gap-5">
        {problem && !isNameProblem(problem) ? <Notice tone="danger" role="alert">{t(problem)}</Notice> : null}
        <Field label={t("group.host.name")} hint={t("group.host.nameHint")} value={name} required maxLength={40} autoComplete="given-name" error={isNameProblem(problem) && problem ? t(problem) : undefined} onChange={(e) => setName(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={timeId} className="text-sm font-medium text-ink">{t("group.host.time")}</label>
          <select id={timeId} value={minutes} onChange={(e) => setMinutes(Number.parseInt(e.target.value, 10))} className="min-h-12 rounded-sm border border-field bg-surface px-3.5 text-[15px] text-ink hover:border-ink-subtle">
            {group ? <option value={0}>{t("group.host.keepTime")}</option> : null}
            {MINUTES.map((m) => <option key={m} value={m}>{m < 60 ? t("group.host.minutes", { count: m }) : t("group.host.hours", { count: m / 60 })}</option>)}
          </select>
        </div>
        <Field label={t("group.host.limit")} hint={t("group.host.limitHint")} value={limit} inputMode="decimal" placeholder="$" maxLength={8} error={badLimit ? t("group.host.limitInvalid") : undefined} onChange={(e) => setLimit(e.target.value)} />
      </form>
    </Sheet>
  );
}
