// One weekday: open/closed switch, its windows (split shifts allowed), copy actions, and the 24h strip.
"use client";
import { useT } from "@maple/i18n";
import { Button, CloseIcon, cx, Icon } from "@maple/ui";
import { DropdownMenu } from "radix-ui";
import { DayTrack } from "./DayTrack.tsx";
import { addMinutes, isOvernight, weekdayKey, type Weekly } from "./hoursModel.ts";

const timeCls = "m-tnum min-h-11 w-full min-w-0 sm:w-[9rem] rounded-sm border border-line bg-surface px-2 sm:px-2.5 max-sm:[&::-webkit-calendar-picker-indicator]:hidden text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
const menuItem = "flex min-h-11 cursor-pointer items-center rounded-sm px-3 text-sm text-ink outline-none data-[highlighted]:bg-sunken";

interface Props {
  readonly weekday: number;
  readonly windows: readonly Weekly[];
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly onChange: (windows: Weekly[]) => void;
  readonly onCopy: (to: "all" | "weekdays") => void;
}

export function DayRow({ weekday, windows, invalid, disabled, onChange, onCopy }: Props) {
  const t = useT();
  const name = t(weekdayKey(weekday));
  const open = windows.length > 0;
  const set = (i: number, patch: Partial<Weekly>) => onChange(windows.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const add = () => {
    const last = windows.at(-1);
    onChange([...windows, last ? { ...last, opens_at: last.closes_at, closes_at: addMinutes(last.closes_at, 120) } : { weekday, opens_at: "11:00", closes_at: "21:00", service: "ALL" }]);
  };

  return (
    <li className={cx("grid gap-x-6 gap-y-3 rounded-[18px] px-3 py-3 transition-colors duration-300 md:grid-cols-[10.5rem_minmax(0,1fr)] xl:grid-cols-[11rem_minmax(0,1fr)_minmax(10rem,22rem)] md:items-center", invalid ? "bg-danger-wash" : "hover:bg-sunken")}>
      <div className="flex items-center justify-between gap-3 md:justify-start">
        <span className="shrink-0 whitespace-nowrap font-medium text-ink">{name}</span>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-muted">
          <input type="checkbox" role="switch" checked={open} disabled={disabled} className="peer sr-only" aria-label={t("hours.openOn", { day: name })}
            onChange={(e) => onChange(e.target.checked ? [{ weekday, opens_at: "11:00", closes_at: "21:00", service: "ALL" }] : [])} />
          <span aria-hidden className="relative h-6 w-10 rounded-full bg-line-strong transition-colors peer-checked:bg-success peer-focus-visible:ring-2 peer-focus-visible:ring-focus after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-surface after:shadow-sm after:transition-transform after:duration-300 after:ease-[var(--ease-spring)] peer-checked:after:translate-x-4 motion-reduce:after:transition-none" />
          <span aria-hidden className="w-14">{open ? t("hours.open") : t("hours.closed")}</span>
        </label>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {windows.map((w, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2 sm:flex">
            <label className="sr-only" htmlFor={`d${weekday}-${i}-o`}>{t("hours.opensOn", { day: name })}</label>
            <input id={`d${weekday}-${i}-o`} type="time" step={900} value={w.opens_at} disabled={disabled} className={timeCls} onChange={(e) => set(i, { opens_at: e.target.value })} />
            <span aria-hidden className="text-ink-subtle">–</span>
            <label className="sr-only" htmlFor={`d${weekday}-${i}-c`}>{t("hours.closesOn", { day: name })}</label>
            <input id={`d${weekday}-${i}-c`} type="time" step={900} value={w.closes_at} disabled={disabled} className={timeCls} onChange={(e) => set(i, { closes_at: e.target.value })} />
            {isOvernight(w) ? <span className="text-sm text-ink-subtle">{t("hours.nextDayNote")}</span> : null}
            <button type="button" disabled={disabled} onClick={() => onChange(windows.filter((_, j) => j !== i))}
              aria-label={t("hours.removeShift", { from: w.opens_at, to: w.closes_at })}
              className="grid size-11 place-items-center rounded-full text-ink-subtle hover:bg-sunken hover:text-ink disabled:opacity-50">
              <Icon icon={CloseIcon} size={18} />
            </button>
          </div>
        ))}
        {open ? (
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" flush="start" size="sm" disabled={disabled || windows.length >= 4} onClick={add}>{t("hours.addShift")}</Button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger disabled={disabled} className="m-press min-h-9 pointer-coarse:min-h-11 rounded-full px-3 text-sm text-ink-muted hover:bg-sunken hover:text-ink disabled:opacity-50">
                {t("hours.copyToAll")}…
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="start" sideOffset={6} className="m-menu z-50 min-w-52 rounded-[20px] border border-line bg-raised p-2 shadow-pop">
                  <DropdownMenu.Item className={menuItem} onSelect={() => onCopy("weekdays")}>{t("hours.copyToWeekdays")}</DropdownMenu.Item>
                  <DropdownMenu.Item className={menuItem} onSelect={() => onCopy("all")}>{t("hours.copyToAll")}</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        ) : null}
      </div>
      <div className="hidden xl:block"><DayTrack windows={windows} /></div>
    </li>
  );
}
