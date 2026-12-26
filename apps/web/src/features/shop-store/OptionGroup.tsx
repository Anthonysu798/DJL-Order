// One option group: cards two across when exactly one must be chosen (radios), rows with a tick otherwise (checkboxes),
// a small stepper when an option can be taken more than once. The real radio or checkbox lies unseen over its whole row,
// so the keyboard, a screen reader and a click all act on the same control.
"use client";
import type { PublicGroup, PublicOption } from "@maple/contracts";
import { chooseOption, groupCount, setOptionQuantity, type Selection } from "@maple/contracts/choices";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, cx, Icon, Tick02Icon } from "@maple/ui";
import { useAllergenWords } from "../allergen-words/index.ts";
import { DishQty } from "./DishQty.tsx";
import { shownName } from "./menuModel.ts";

type State = "unknown" | "none" | "some";
const stateOf = (o: PublicOption): State => (o.allergens === "UNKNOWN" ? "unknown" : o.allergens.length === 0 ? "none" : "some");
/** When every option has the same empty answer it is said once, under the group's name. */
const sharedState = (g: PublicGroup): Exclude<State, "some"> | null => {
  const [first, ...rest] = g.options.map(stateOf);
  return first && first !== "some" && rest.every((s) => s === first) ? first : null;
};
const isSingle = (g: PublicGroup) => g.max_select === 1 && g.min_select === 1;

interface Props { readonly group: PublicGroup; readonly selection: Selection; readonly onChange: (next: Selection) => void }
interface RowProps extends Props { readonly option: PublicOption; readonly facts: boolean }

/** What one option says: its name, the restaurant's own name when that differs, its allergens, and what it adds or takes off. */
function useOptionWords({ group, option, selection, facts }: RowProps) {
  const t = useT();
  const locale = useLocale();
  const words = useAllergenWords();
  const { name, original } = shownName(option, locale);
  const priced = group.options.some((o) => o.price_delta_cents !== 0);
  // A price can go down as well as up: the sign is always shown. "Included" is said only where a sibling costs more or less.
  const extra = !option.available ? t("shop.store.soldOut")
    : option.price_delta_cents !== 0 ? formatCents(option.price_delta_cents, locale, { signed: true })
      : priced && isSingle(group) ? t("dish.included") : null;
  return {
    name, extra,
    own: original ? <span className="dish-alt">{original}</span> : null,
    allergens: facts ? <span className="dish-al">{words.option(option.allergens)}</span> : null,
    qty: selection.get(group.stable_key)?.get(option.stable_key) ?? 0,
    full: groupCount(selection, group.stable_key) >= group.max_select,
  };
}

function CountRow(props: RowProps) {
  const { group, option, selection, onChange } = props;
  const t = useT();
  const { name, own, allergens, extra, qty, full } = useOptionWords(props);
  return (
    <div className={cx("opt n", qty > 0 && "on", !option.available && "off")}>
      <span className="dish-opt-t">{name}{own}{allergens}</span>
      {extra ? <span className="pr">{extra}</span> : null}
      <DishQty small value={qty} min={0} max={full ? qty : group.max_qty_per_option} disabled={!option.available} onChange={(n) => onChange(setOptionQuantity(selection, group, option.stable_key, n))}
        increaseLabel={t("shop.item.more", { name })} decreaseLabel={t("shop.item.fewer", { name })} />
    </div>
  );
}

function CardRow(props: RowProps) {
  const { group, option, selection, onChange } = props;
  const { name, own, allergens, extra, qty } = useOptionWords(props);
  const off = !option.available;
  return (
    <label className={cx("dish-sz press", qty > 0 && "on", off && "off")}>
      <input className="dish-in" type="radio" name={`group-${group.stable_key}`} checked={qty > 0} disabled={off}
        onChange={(e) => onChange(chooseOption(selection, group, option.stable_key, e.currentTarget.checked))} />
      <span className="mk" />
      <span className="dish-sz-t"><b>{name}</b>{own}{extra ? <span className="m">{extra}</span> : null}{allergens}</span>
    </label>
  );
}

function TickRow(props: RowProps) {
  const { group, option, selection, onChange } = props;
  const { name, own, allergens, extra, qty, full } = useOptionWords(props);
  const off = !option.available || (qty === 0 && full && group.max_select > 1);
  return (
    <label className={cx("opt", qty > 0 && "on", off && "off")}>
      <input className="dish-in" type="checkbox" name={`group-${group.stable_key}`} checked={qty > 0} disabled={off}
        onChange={(e) => onChange(chooseOption(selection, group, option.stable_key, e.currentTarget.checked))} />
      <span className="mk sq"><Icon icon={Tick02Icon} size={16} className="i s" /></span>
      <span className="dish-opt-t">{name}{own}{allergens}</span>
      {extra ? <span className="pr">{extra}</span> : null}
    </label>
  );
}

function useRule(g: PublicGroup): string {
  const t = useT();
  if (g.min_select === 0) return t("shop.item.chooseUpTo", { count: g.max_select });
  if (g.min_select === g.max_select) return g.min_select === 1 ? t("shop.item.chooseOne") : t("shop.item.chooseCount", { count: g.min_select });
  return t("shop.item.chooseRange", { min: g.min_select, max: g.max_select });
}

/** Beside the group's name: "Required" until enough is chosen, then "Chosen"; for a free choice of several, how many so far. */
function GroupState({ group, count }: { readonly group: PublicGroup; readonly count: number }) {
  const t = useT();
  if (group.min_select > 0) {
    const done = count >= group.min_select;
    return <span className={done ? "dish-req ok" : "dish-req"}>{done ? t("dish.chosen") : t("shop.item.required")}</span>;
  }
  return group.max_select > 1 ? <span className="m">{t("dish.picked", { chosen: count, max: group.max_select })}</span> : null;
}

export const groupFieldId = (key: string) => `choice-${key}`;

/** `missing` marks a required group left unanswered after a try to add; `fresh` is one a choice has just opened. */
export function OptionGroup({ group, selection, onChange, missing, fresh = false }: Props & { readonly missing: boolean; readonly fresh?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const { name } = shownName(group, locale);
  const rule = useRule(group);
  const id = groupFieldId(group.stable_key);
  const shared = sharedState(group);
  const Row = group.max_qty_per_option > 1 ? CountRow : isSingle(group) ? CardRow : TickRow;
  const rows = group.options.map((o) => <Row key={o.stable_key} group={group} option={o} selection={selection} onChange={onChange} facts={shared === null} />);
  return (
    <div id={id} role="group" tabIndex={-1} aria-labelledby={`${id}-name`} aria-describedby={missing ? `${id}-rule ${id}-error` : `${id}-rule`} className={cx("dish-grp", missing && "bad", fresh && "fresh")}>
      <div className="dish-grp-h">
        <h3 id={`${id}-name`}>{name}</h3>
        <GroupState group={group} count={groupCount(selection, group.stable_key)} />
      </div>
      <p id={`${id}-rule`} className="m">{rule}</p>
      {shared ? <p className="m">{t(shared === "unknown" ? "shop.store.allergensGroupUnknown" : "shop.store.allergensOptionNone")}</p> : null}
      {missing ? <p id={`${id}-error`} className="err"><Icon icon={AlertCircleIcon} size={16} className="i s" />{t("shop.item.chooseThis", { group: name })}</p> : null}
      {Row === CardRow ? <div className="dish-szs">{rows}</div> : rows}
    </div>
  );
}
