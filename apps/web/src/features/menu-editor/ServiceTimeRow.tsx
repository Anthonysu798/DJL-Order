// One serving time: the days it applies to and its hours. An end before the start runs past midnight.
"use client";
import { formatServiceTimes, useLocale, useT } from "@maple/i18n";
import { CloseIcon, cx, Icon } from "@maple/ui";
import { useId } from "react";
import { WEEKDAYS, weekdayKey } from "../hours-editor/index.ts";
import { toggleDay, type TimeRow } from "./categoryForm.ts";

interface Props { readonly row: TimeRow; readonly number: number; readonly onChange: (row: TimeRow) => void; readonly onRemove?: (() => void) | undefined }

const time = "m-tnum min-h-11 w-full min-w-0 rounded-sm border border-line bg-surface px-2 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function ServiceTimeRow({ row, number, onChange, onRemove }: Props) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const short = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const complete = row.days.length > 0 && row.from !== "" && row.to !== "";
  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-line p-3">
      <legend className="sr-only">{t("menu.categories.timeNumber", { number })}</legend>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d) => {
          const on = row.days.includes(d);
          return (
            <button key={d} type="button" aria-pressed={on} aria-label={t(weekdayKey(d))} onClick={() => onChange(toggleDay(row, d))}
              className={cx("min-h-11 rounded-sm border text-sm font-medium transition-colors", on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink")}>
              {short.format(Date.UTC(2024, 0, d))}
            </button>
          );
        })}
      </div>
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5"><label htmlFor={`${id}-from`} className="text-sm text-ink-muted">{t("menu.categories.from")}</label>
          <input id={`${id}-from`} type="time" step={900} required value={row.from} className={time} onChange={(e) => onChange({ ...row, from: e.target.value })} /></div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5"><label htmlFor={`${id}-to`} className="text-sm text-ink-muted">{t("menu.categories.to")}</label>
          <input id={`${id}-to`} type="time" step={900} required value={row.to} className={time} onChange={(e) => onChange({ ...row, to: e.target.value })} /></div>
        {onRemove ? (
          <button type="button" onClick={onRemove} aria-label={t("menu.categories.removeTime", { number })}
            className="grid size-11 place-items-center rounded-sm text-ink-muted hover:bg-sunken hover:text-danger"><Icon icon={CloseIcon} size={18} /></button>
        ) : null}
      </div>
      {complete ? <p className="m-tnum text-sm text-ink-subtle">{formatServiceTimes([row], locale)}{row.to < row.from ? ` · ${t("hours.nextDayNote")}` : ""}</p> : null}
    </fieldset>
  );
}
