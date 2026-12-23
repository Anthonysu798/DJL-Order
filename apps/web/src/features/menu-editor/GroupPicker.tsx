// Option groups on one item: attach from the library, detach, and put them in the order customers answer them (08 §6).
"use client";
import type { MenuWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { CloseIcon, Icon, SortableList } from "@maple/ui";
import { groupRule } from "./groupRule.ts";

const MAX_GROUPS = 20;

export function GroupPicker({ menu, keys, onChange }: { readonly menu: MenuWire; readonly keys: readonly string[]; readonly onChange: (keys: string[]) => void }) {
  const t = useT();
  const attached = keys.flatMap((k) => menu.groups.filter((g) => g.stable_key === k)).map((g) => ({ ...g, id: g.stable_key }));
  const free = menu.groups.filter((g) => !keys.includes(g.stable_key));
  return (
    <section className="flex flex-col gap-2" aria-labelledby="item-groups">
      <h3 id="item-groups" className="text-sm font-medium text-ink">{t("menu.editor.groups")}</h3>
      {attached.length === 0 ? <p className="text-sm text-ink-subtle">{t("menu.editor.noGroups")}</p> : (
        <SortableList entries={attached} label={t("menu.editor.groups")} onOrder={onChange} render={(g) => (
          <div className="flex items-center justify-between gap-1">
            <span className="min-w-0"><span className="block truncate text-[15px] text-ink">{g.name}</span><span className="block text-sm text-ink-subtle">{groupRule(t, g)}</span></span>
            <button type="button" aria-label={t("menu.library.detach", { name: g.name })} onClick={() => onChange(keys.filter((k) => k !== g.id))}
              className="m-press grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-sunken hover:text-danger"><Icon icon={CloseIcon} size={15} /></button>
          </div>
        )} />
      )}
      {free.length > 0 && keys.length < MAX_GROUPS ? (
        <select aria-label={t("menu.library.attach")} value="" onChange={(e) => e.target.value && onChange([...keys, e.target.value])}
          className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <option value="">{t("menu.library.attach")}</option>
          {free.map((g) => <option key={g.stable_key} value={g.stable_key}>{g.name}</option>)}
        </select>
      ) : null}
      {menu.groups.length === 0 ? <p className="text-sm text-ink-subtle">{t("menu.library.makeFirst")}</p> : null}
    </section>
  );
}
