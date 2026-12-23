// One option group: radios when exactly one must be chosen, checkboxes otherwise, steppers when an option can repeat.
"use client";
import type { PublicGroup, PublicOption } from "@maple/contracts";
import { chooseOption, groupCount, setOptionQuantity, type Selection } from "@maple/contracts/choices";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { cx, Stepper } from "@maple/ui";
import { shownName } from "./menuModel.ts";

interface Props { readonly group: PublicGroup; readonly selection: Selection; readonly onChange: (next: Selection) => void }

function OptionRow({ group, option, selection, onChange }: Props & { readonly option: PublicOption }) {
  const t = useT();
  const locale = useLocale();
  const qty = selection.get(group.stable_key)?.get(option.stable_key) ?? 0;
  const full = groupCount(selection, group.stable_key) >= group.max_select;
  const { name, original } = shownName(option, locale);
  const extra = !option.available ? t("shop.store.soldOut") : option.price_delta_cents !== 0 ? formatCents(option.price_delta_cents, locale, { signed: true }) : null;
  const words = (
    <><span className={cx("min-w-0 flex-1 break-words", option.available ? "text-ink" : "text-ink-subtle")}>{name}{original ? <span className="ml-2 text-sm text-ink-subtle">{original}</span> : null}</span>{extra ? <span className="m-tnum shrink-0 text-sm text-ink-subtle">{extra}</span> : null}</>
  );
  if (group.max_qty_per_option > 1) {
    return (
      <div className="flex min-h-12 items-center gap-3 py-1 text-[15px]">
        {words}
        <Stepper value={qty} min={0} max={full ? qty : group.max_qty_per_option} disabled={!option.available} onChange={(n) => onChange(setOptionQuantity(selection, group, option.stable_key, n))}
          increaseLabel={t("shop.item.more", { name })} decreaseLabel={t("shop.item.fewer", { name })} />
      </div>
    );
  }
  const single = group.max_select === 1 && group.min_select === 1;
  const off = !option.available || (!single && qty === 0 && full && group.max_select > 1);
  return (
    <label className={cx("-mx-3 flex min-h-12 items-center gap-3 rounded-[14px] px-3 py-1 text-[15px] transition-colors duration-200", off ? "cursor-not-allowed" : "cursor-pointer hover:bg-sunken has-checked:bg-accent-wash")}>
      <input type={single ? "radio" : "checkbox"} name={`group-${group.stable_key}`} checked={qty > 0} disabled={off} className="size-5 shrink-0 accent-accent"
        onChange={(e) => onChange(chooseOption(selection, group, option.stable_key, e.currentTarget.checked))} />
      {words}
    </label>
  );
}

function useRule(g: PublicGroup): string {
  const t = useT();
  if (g.min_select === 0) return t("shop.item.chooseUpTo", { count: g.max_select });
  if (g.min_select === g.max_select) return g.min_select === 1 ? t("shop.item.chooseOne") : t("shop.item.chooseCount", { count: g.min_select });
  return t("shop.item.chooseRange", { min: g.min_select, max: g.max_select });
}

export const groupFieldId = (key: string) => `choice-${key}`;

export function OptionGroup({ group, selection, onChange, missing }: Props & { readonly missing: boolean }) {
  const t = useT();
  const locale = useLocale();
  const { name } = shownName(group, locale);
  const rule = useRule(group);
  const id = groupFieldId(group.stable_key);
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={missing ? `${id}-error` : undefined} className={cx("scroll-mt-4 rounded-[20px] outline-none transition-[background-color,padding] duration-300", missing && "bg-danger-wash p-4")}>
      <legend className="float-left mb-1 flex w-full flex-wrap items-baseline justify-between gap-x-3 text-[15px]">
        <span className="font-display text-[17px] font-medium text-ink">{name}</span>
        <span className="text-sm text-ink-subtle">{rule}{group.min_select > 0 ? ` · ${t("shop.item.required")}` : ""}</span>
      </legend>
      {missing ? <p id={`${id}-error`} className="clear-both m-fault">{t("shop.item.chooseThis", { group: name })}</p> : null}
      <div className="clear-both">{group.options.map((o) => <OptionRow key={o.stable_key} group={group} option={o} selection={selection} onChange={onChange} />)}</div>
    </fieldset>
  );
}
