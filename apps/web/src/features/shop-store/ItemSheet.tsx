// One item: what it is, its choices, how many, and the price of exactly that. The price on the button is a preview of
// server prices; the cart's answer is what counts (AGENTS §5 Money).
"use client";
import type { PublicItem } from "@maple/contracts";
import { activeGroupKeys, chosenAllergens, initialSelection, missingGroups, previewCents, toCartOptions, type Selection } from "@maple/contracts/choices";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Button, Notice, Sheet, Stepper } from "@maple/ui";
import { useId, useMemo, useState } from "react";
import type { AddLine } from "../shop-cart/index.ts";
import { ItemFacts } from "./ItemFacts.tsx";
import { choiceItem, shownName, type Groups } from "./menuModel.ts";
import { groupFieldId, OptionGroup } from "./OptionGroup.tsx";

const NOTE_MAX = 140;

interface Props {
  readonly item: PublicItem;
  readonly groups: Groups;
  readonly orderable: boolean;
  readonly busy: boolean;
  readonly problem: string | null;
  readonly onClose: () => void;
  readonly onAdd: (line: AddLine) => void;
}

function NoteField({ value, onChange }: { readonly value: string; readonly onChange: (v: string) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">{t("shop.item.instructions")}</label>
      <textarea id={id} rows={2} maxLength={NOTE_MAX} value={value} aria-describedby={`${id}-hint`} onChange={(e) => onChange(e.target.value)}
        className="rounded-sm border border-field bg-surface px-3 py-2.5 text-base text-ink hover:border-ink-subtle" />
      <p id={`${id}-hint`} className="text-sm text-ink-subtle">{t("shop.item.instructionsHint")}{value.length > NOTE_MAX - 40 ? ` ${t("shop.item.left", { count: NOTE_MAX - value.length })}` : ""}</p>
    </div>
  );
}

export function ItemSheet({ item, groups, orderable, busy, problem, onClose, onAdd }: Props) {
  const t = useT();
  const locale = useLocale();
  const choice = useMemo(() => choiceItem(item), [item]);
  const [selection, setSelection] = useState<Selection>(() => initialSelection(choice, groups));
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { name, original } = shownName(item, locale);
  const missing = missingGroups(choice, groups, selection);
  const price = formatCents(previewCents(choice, groups, selection, quantity), locale);

  const add = () => {
    setTried(true);
    if (missing[0]) { document.getElementById(groupFieldId(missing[0]))?.focus(); return; }
    const text = note.trim();
    onAdd({ op: "add", item_key: item.stable_key, quantity, options: [...toCartOptions(choice, groups, selection)], ...(text ? { special_instructions: text } : {}) });
  };
  const footer = orderable && item.available ? (
    <div className="flex w-full items-center gap-3">
      <Stepper value={quantity} min={1} max={item.max_qty_per_order} onChange={setQuantity} disabled={busy} increaseLabel={t("shop.item.more", { name })} decreaseLabel={t("shop.item.fewer", { name })} />
      <Button variant="primary" size="lg" shape="key" className="m-tnum min-w-0 flex-1" busy={busy} onClick={add}>{busy ? t("shop.item.adding") : t("shop.item.add", { price })}</Button>
    </div>
  ) : undefined;
  return (
    <Sheet open plain onOpenChange={(open) => { if (!open) onClose(); }} title={name} description={original ?? undefined} closeLabel={t("shop.item.close")} footer={footer}>
      <div className="flex flex-col gap-6">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        {!item.available ? <Notice tone="warning">{t(item.unavailable_reason === "NOT_SERVED_NOW" ? "shop.store.notServedNow" : "shop.store.soldOut")}</Notice> : null}
        <div className="flex flex-col gap-2">
          {item.description ?? item.description_short ? <p className="text-[15px] break-words text-ink-muted">{item.description ?? item.description_short}</p> : null}
          <ItemFacts item={item} groups={groups} full chosen={chosenAllergens(item.allergens, choice, groups, selection)} />
        </div>
        {activeGroupKeys(choice, groups, selection).map((key) => {
          const group = groups.get(key);
          return group ? <OptionGroup key={key} group={group} selection={selection} onChange={setSelection} missing={tried && missing.includes(key)} /> : null;
        })}
        {footer ? <NoteField value={note} onChange={setNote} /> : null}
        <p className="text-sm text-ink-subtle">{t("shop.store.allergenNote")}</p>
      </div>
    </Sheet>
  );
}
