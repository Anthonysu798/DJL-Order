// The library: every option group with its rule and how many items use it. Options on the live menu can be sold out here.
"use client";
import type { AvailabilityEntry, MenuWire } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AddIcon, Button } from "@maple/ui";
import { groupRule } from "./groupRule.ts";
import { SoldOutControl } from "./SoldOutControl.tsx";
import type { SoldOutUntil } from "./useMenuDraft.ts";

interface Props {
  readonly menu: MenuWire;
  readonly liveKeys: ReadonlySet<string>;
  readonly soldOut: readonly AvailabilityEntry[];
  readonly timeZone: string;
  readonly pending: boolean;
  /** Missing for STAFF: they can sell out an option but not change the menu. */
  readonly onEdit?: ((key: string | null) => void) | undefined;
  readonly onSoldOut: (key: string, until: SoldOutUntil) => void;
}

export function OptionGroupList(p: Props) {
  const t = useT();
  const locale = useLocale();
  const { onEdit } = p;
  const uses = (key: string) => p.menu.items.filter((i) => i.group_keys.includes(key)).length;
  return (
    <div className="flex flex-col gap-5">
      {p.menu.groups.length === 0 ? <p className="text-[15px] text-ink-muted">{t("menu.library.empty")}</p> : null}
      {p.menu.groups.map((g) => (
        <section key={g.stable_key} aria-label={g.name} className="border-t border-line">
          <header className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <h3 className="truncate text-[15px] font-medium text-ink">{g.name}</h3>
              <p className="text-sm text-ink-subtle">{groupRule(t, g)} · {t("menu.library.usedBy", { count: uses(g.stable_key) })}</p>
            </div>
            {onEdit ? <Button size="sm" aria-label={t("menu.library.editOne", { name: g.name })} onClick={() => onEdit(g.stable_key)}>{t("common.actions.edit")}</Button> : null}
          </header>
          <ul className="divide-y divide-line border-t border-line">
            {[...g.options].sort((a, b) => a.sort - b.sort).map((o) => (
              <li key={o.stable_key} className="flex min-h-11 items-center justify-between gap-3 py-1">
                <span className="min-w-0 truncate text-[15px] text-ink">{o.name}{o.price_delta_cents === 0 ? null : <span className="m-tnum ml-2 text-sm text-ink-subtle">{o.price_delta_cents > 0 ? "+" : ""}{formatCents(o.price_delta_cents, locale)}</span>}</span>
                {p.liveKeys.has(o.stable_key) ? (
                  <SoldOutControl name={o.name} entry={p.soldOut.find((e) => e.kind === "OPTION" && e.stable_key === o.stable_key)} timeZone={p.timeZone} disabled={p.pending}
                    onChange={(until) => p.onSoldOut(o.stable_key, until)} />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {onEdit ? <Button icon={AddIcon} className="self-start" onClick={() => onEdit(null)}>{t("menu.library.add")}</Button> : null}
    </div>
  );
}
