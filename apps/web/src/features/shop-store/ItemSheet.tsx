// One dish: its photo, what it is, its choices, how many, and the price of exactly that. The price on the button is a
// preview of server prices; the cart's answer is what counts (AGENTS §5 Money). Adding with a required choice still open
// goes to the first such group and marks it, instead of sending a line the server would refuse.
"use client";
import type { PublicItem } from "@maple/contracts";
import { activeGroupKeys, chosenAllergens, initialSelection, missingGroups, previewCents, toCartOptions, type Selection } from "@maple/contracts/choices";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Clock01Icon, Icon } from "@maple/ui";
import { useMemo, useState } from "react";
import type { AddLine } from "../shop-cart/index.ts";
import { DishAbout, DishDialog, DishTitle } from "./DishDialog.tsx";
import { DishFooter } from "./DishFooter.tsx";
import { DishNote } from "./DishNote.tsx";
import { DishPhoto } from "./DishPhoto.tsx";
import { ItemFacts } from "./ItemFacts.tsx";
import { choiceItem, shownName, startsFrom, type Groups } from "./menuModel.ts";
import { groupFieldId, OptionGroup } from "./OptionGroup.tsx";

interface Props {
  readonly item: PublicItem;
  readonly groups: Groups;
  readonly orderable: boolean;
  readonly busy: boolean;
  readonly problem: string | null;
  readonly onClose: () => void;
  readonly onAdd: (line: AddLine) => void;
}

/** Brings a group the customer still has to answer into view and gives it the focus, so a screen reader says its name
 *  and what is wrong. How the sheet scrolls there (smoothly, or at once for reduced motion) is the stylesheet's choice. */
function goToGroup(key: string): void {
  const group = document.getElementById(groupFieldId(key));
  group?.focus({ preventScroll: true });
  group?.scrollIntoView({ block: "start" });
}

function NotNow({ item }: { readonly item: PublicItem }) {
  const t = useT();
  const later = item.unavailable_reason === "NOT_SERVED_NOW";
  return <p className="dish-off"><Icon icon={later ? Clock01Icon : AlertCircleIcon} size={20} className="i" />{t(later ? "shop.store.notServedNow" : "shop.store.soldOut")}</p>;
}

export function ItemSheet({ item, groups, orderable, busy, problem, onClose, onAdd }: Props) {
  const t = useT();
  const locale = useLocale();
  const choice = useMemo(() => choiceItem(item), [item]);
  const [selection, setSelection] = useState<Selection>(() => initialSelection(choice, groups));
  // The groups in view when the sheet opened; one that a choice opens later rises in.
  const [atOpen] = useState<ReadonlySet<string>>(() => new Set(activeGroupKeys(choice, groups, initialSelection(choice, groups))));
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { name, original } = shownName(item, locale);
  const missing = missingGroups(choice, groups, selection);
  const about = item.description ?? item.description_short;
  const listed = formatCents(item.price_cents, locale);
  const canAdd = orderable && item.available;

  const add = () => {
    setTried(true);
    if (missing[0]) { goToGroup(missing[0]); return; }
    const text = note.trim();
    onAdd({ op: "add", item_key: item.stable_key, quantity, options: [...toCartOptions(choice, groups, selection)], ...(text ? { special_instructions: text } : {}) });
  };
  const footer = canAdd ? (
    <DishFooter name={name} quantity={quantity} max={item.max_qty_per_order} price={formatCents(previewCents(choice, groups, selection, quantity), locale)}
      busy={busy} problem={problem} onQuantity={setQuantity} onAdd={add} />
  ) : undefined;
  return (
    <DishDialog closeLabel={t("shop.item.close")} busy={busy} described={Boolean(about)} onClose={onClose} footer={footer}>
      <DishPhoto src={item.image_url} />
      <div className="dish-top">
        <DishTitle>{name}</DishTitle>
        <span className="dish-pr">{startsFrom(item, groups) ? t("shop.store.from", { price: listed }) : listed}</span>
      </div>
      {original ? <p className="dish-orig">{original}</p> : null}
      {about ? <DishAbout>{about}</DishAbout> : null}
      <ItemFacts item={item} groups={groups} full chosen={chosenAllergens(item.allergens, choice, groups, selection)} />
      {problem && !canAdd ? <p role="alert" className="alert"><Icon icon={AlertCircleIcon} size={20} className="i" />{problem}</p> : null}
      {!item.available ? <NotNow item={item} /> : null}
      {activeGroupKeys(choice, groups, selection).map((key) => {
        const group = groups.get(key);
        return group ? <OptionGroup key={key} group={group} selection={selection} onChange={setSelection} missing={tried && missing.includes(key)} fresh={!atOpen.has(key)} /> : null;
      })}
      {canAdd ? <DishNote value={note} onChange={setNote} /> : null}
      <p className="m dish-fine">{t("shop.store.allergenNote")}</p>
    </DishDialog>
  );
}
