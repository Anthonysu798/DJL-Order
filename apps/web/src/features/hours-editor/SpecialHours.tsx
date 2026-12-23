// Holiday / one-off overrides (02 §3): closed all day, or replacement hours for that date.
"use client";
import { useT } from "@maple/i18n";
import { Button, CloseIcon, cx, EmptyState, Icon } from "@maple/ui";
import type { Override } from "./hoursModel.ts";

const inputCls = "min-h-11 rounded-sm border border-line bg-surface px-2.5 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60";

interface Props {
  readonly overrides: readonly Override[];
  readonly today: string;
  readonly invalidDates: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onChange: (next: Override[]) => void;
}

export function SpecialHours({ overrides, today, invalidDates, disabled, onChange }: Props) {
  const t = useT();
  const set = (i: number, patch: Partial<Override>) => onChange(overrides.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const add = () => onChange([...overrides, { date: today, closed: true, opens_at: null, closes_at: null, note: null }]);
  return (
    <div className="flex flex-col">
      {overrides.length === 0 ? <EmptyState compact title={t("hours.noSpecial")} /> : (
        <ul className="divide-y divide-line">
          {overrides.map((o, i) => (
            <li key={i} className={cx("flex flex-wrap items-end gap-3 py-4", invalidDates.has(o.date) && "bg-danger-wash/50")}>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">{t("hours.date")}
                <input type="date" min={today} value={o.date} disabled={disabled} className={`${inputCls} m-tnum`} onChange={(e) => set(i, { date: e.target.value })} />
              </label>
              <label className="inline-flex min-h-11 items-center gap-2 text-[15px] text-ink">
                <input type="checkbox" checked={o.closed} disabled={disabled} className="size-4 accent-[var(--m-accent)]"
                  onChange={(e) => set(i, e.target.checked ? { closed: true, opens_at: null, closes_at: null } : { closed: false, opens_at: "11:00", closes_at: "17:00" })} />
                {t("hours.closedAllDay")}
              </label>
              {!o.closed ? (
                <div className="flex items-end gap-2">
                  <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">{t("hours.opens")}
                    <input type="time" step={900} value={o.opens_at ?? ""} disabled={disabled} className={`${inputCls} m-tnum w-[9rem]`} onChange={(e) => set(i, { opens_at: e.target.value || null })} />
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">{t("hours.closes")}
                    <input type="time" step={900} value={o.closes_at ?? ""} disabled={disabled} className={`${inputCls} m-tnum w-[9rem]`} onChange={(e) => set(i, { closes_at: e.target.value || null })} />
                  </label>
                </div>
              ) : null}
              <label className="flex min-w-[12rem] flex-1 flex-col gap-1.5 text-sm font-medium text-ink">{t("hours.note")}
                <input type="text" maxLength={120} value={o.note ?? ""} disabled={disabled} className={inputCls} onChange={(e) => set(i, { note: e.target.value || null })} />
              </label>
              <button type="button" disabled={disabled} onClick={() => onChange(overrides.filter((_, j) => j !== i))} aria-label={t("hours.removeSpecial", { date: o.date })}
                className="m-press grid size-11 place-items-center rounded-full text-ink-subtle hover:bg-sunken hover:text-ink disabled:opacity-50">
                <Icon icon={CloseIcon} size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-line py-3">
        <Button variant="secondary" size="sm" disabled={disabled || overrides.length >= 60} onClick={add}>{t("hours.addSpecial")}</Button>
      </div>
    </div>
  );
}
