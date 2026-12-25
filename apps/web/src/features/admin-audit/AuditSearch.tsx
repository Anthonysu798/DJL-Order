// The search over the audit log: a plain form whose fields land in the address, so a search can be passed on. The two
// days are checked here: a last day before the first is said under the field and never sent.
"use client";
import { useT } from "@maple/i18n";
import { Button, Field } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { DAYS, endsBeforeStart, FILTERS, type AuditFilters } from "./filters.ts";

interface Props {
  readonly filters: AuditFilters;
  readonly saving: boolean;
  /** Why the download did not come, in plain words, under the button that was pressed. */
  readonly problem: string | null;
  readonly onExport: () => void;
}

export function AuditSearch({ filters, saving, problem, onExport }: Props) {
  const t = useT();
  const [days, setDays] = useState({ from: filters.from ?? "", to: filters.to ?? "" });
  const wrong = endsBeforeStart(days.from, days.to);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    if (!wrong) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLInputElement>("input[name=to]")?.focus();
  };
  return (
    <form action="/admin/audit" onSubmit={submit} className="grid items-start gap-4 sm:grid-cols-3">
      {FILTERS.map((k) => <Field key={k} name={k} label={t(`tools.audit.${k}`)} hint={t(`tools.audit.${k}Hint`)} defaultValue={filters[k] ?? ""} maxLength={60} autoComplete="off" spellCheck={false} />)}
      {DAYS.map((k) => (
        <Field key={k} type="date" name={k} label={t(`tools.audit.${k}`)} hint={t(`tools.audit.${k}Hint`)} error={k === "to" && wrong ? t("tools.audit.toWrong") : null} value={days[k]}
          onChange={(e) => setDays((d) => ({ ...d, [k]: e.target.value }))} />
      ))}
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" variant="primary">{t("tools.audit.find")}</Button>
        <Button busy={saving} onClick={onExport}>{t("tools.audit.export")}</Button>
      </div>
      {problem ? <p role="alert" className="m-fault sm:col-span-3">{problem}</p> : null}
    </form>
  );
}
