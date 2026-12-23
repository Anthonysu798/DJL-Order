// One option group: radios for a required single choice, checkboxes otherwise, steppers when an option can be taken
// more than once (max_qty_per_option > 1). Names and prices are server data, rendered as text.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { Stepper } from "../../controls/index.ts";
import type { FullMenuGroup } from "../../payloads/index.ts";
import { chooseOption, groupCount, setOptionQuantity, type Selection } from "./optionSelection.ts";

interface Props {
  readonly group: FullMenuGroup;
  readonly selection: Selection;
  readonly onChange: (next: Selection) => void;
}

type Option = FullMenuGroup["options"][number];

function OptionRow({ group, option, selection, onChange }: Props & { readonly option: Option }) {
  const t = useT();
  const locale = useLocale();
  const qty = selection.get(group.stable_key)?.get(option.stable_key) ?? 0;
  const full = groupCount(selection, group.stable_key) >= group.max_select;
  const delta = option.price_delta_cents !== 0 ? formatCents(option.price_delta_cents, locale, { signed: true }) : null;
  const status = option.available ? delta : t("agent.widget.soldOut");

  if (group.max_qty_per_option > 1) {
    return (
      <div className={`w-option${option.available ? "" : " w-option--off"}`}>
        <span className="w-option__name">{option.name}{status && <span className="w-meta w-tnum"> {status}</span>}</span>
        <Stepper
          value={qty} min={0} max={full ? qty : group.max_qty_per_option}
          disabled={!option.available}
          increaseLabel={t("agent.widget.increase", { name: option.name })} decreaseLabel={t("agent.widget.decrease", { name: option.name })}
          onChange={(n) => onChange(setOptionQuantity(selection, group, option.stable_key, n))}
        />
      </div>
    );
  }
  const radio = group.max_select === 1 && group.min_select >= 1;
  return (
    <label className={`w-option${option.available ? "" : " w-option--off"}`}>
      <input
        type={radio ? "radio" : "checkbox"} name={`g-${group.stable_key}`} checked={qty > 0}
        disabled={!option.available || (!radio && qty === 0 && full && group.max_select > 1)}
        onChange={(e) => onChange(chooseOption(selection, group, option.stable_key, e.currentTarget.checked))}
      />
      <span className="w-option__name">{option.name}</span>
      {status && <span className="w-meta w-tnum">{status}</span>}
    </label>
  );
}

export function OptionGroupField({ group, selection, onChange, missing }: Props & { readonly missing: boolean }) {
  const t = useT();
  return (
    <fieldset className="w-group">
      <legend>
        <span>{group.name}</span>
        {group.min_select > 0 && <span className={missing ? "w-tag w-notice--warning" : "w-tag"}>{t("agent.widget.required")}</span>}
        {group.max_select > 1 && <span className="w-meta">{t("agent.widget.chooseUpTo", { count: group.max_select })}</span>}
      </legend>
      {group.options.map((option) => (
        <OptionRow key={option.stable_key} group={group} option={option} selection={selection} onChange={onChange} />
      ))}
    </fieldset>
  );
}
