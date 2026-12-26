// The lines of the order, as the approved design draws them: name and choices, a light stepper, the line's price.
// Quantity and removal are sent one at a time; the next is possible once the server answered. The minus of the last one
// removes the dish. `dense` is the panel beside a menu; without it a line has room for allergens and its own "Remove".
// In a group order the lines stand together per person.
"use client";
import type { CartLineView, CartOperation } from "@maple/contracts";
import { formatCents, formatList, useLocale, useT } from "@maple/i18n";
import { Delete02Icon, Icon, MinusSignIcon, PlusSignIcon } from "@maple/ui";
import { useAllergenWords } from "../allergen-words/index.ts";
import "./styles/bag.css";

type Edit = (op: CartOperation) => void;
const MAX_QUANTITY = 99;

/** The buttons stay focusable while a change is on its way (a disabled button drops the keyboard's place); a press then does nothing. */
function Quantity({ line, busy, onEdit }: { readonly line: CartLineView; readonly busy: boolean; readonly onEdit: Edit }) {
  const t = useT();
  const last = line.quantity <= 1;
  const full = line.quantity >= MAX_QUANTITY;
  const fewer: CartOperation = last ? { op: "remove", line_id: line.line_id } : { op: "set_quantity", line_id: line.line_id, quantity: line.quantity - 1 };
  return (
    <div className="stp l" role="group" aria-label={t("shop.item.quantity")}>
      <button type="button" aria-disabled={busy || undefined} aria-label={last ? t("shop.cart.removeItem", { name: line.name }) : t("shop.item.fewer", { name: line.name })} onClick={() => { if (!busy) onEdit(fewer); }}>
        <Icon icon={last ? Delete02Icon : MinusSignIcon} className="i s" />
      </button>
      <b>{line.quantity}</b>
      <button type="button" className={full ? "end" : undefined} aria-disabled={busy || full || undefined} aria-label={t("shop.item.more", { name: line.name })}
        onClick={() => { if (!busy && !full) onEdit({ op: "set_quantity", line_id: line.line_id, quantity: line.quantity + 1 }); }}>
        <Icon icon={PlusSignIcon} className="i s" />
      </button>
    </div>
  );
}

interface LineProps { readonly line: CartLineView; readonly busy: boolean; /** Null: to read, not to change. */ readonly onEdit: Edit | null; readonly dense: boolean }

function Line({ line, busy, onEdit, dense }: LineProps) {
  const t = useT();
  const locale = useLocale();
  const allergens = useAllergenWords().dish(line.allergens);
  const options = formatList(line.options.map((o) => (o.quantity > 1 ? `${o.quantity} × ${o.name}` : o.name)), locale);
  const gone = onEdit !== null && !line.available;
  return (
    <li className={dense ? "bag-line" : "bag-line roomy"}>
      <div className="bag-line-tx">
        <p className="n">{onEdit ? null : <span className="q">{t("bag.times", { qty: line.quantity })} </span>}{line.name}</p>
        {options ? <p className="m">{options}</p> : null}
        {dense ? null : <p className="m">{allergens}</p>}
        {line.special_instructions ? <p className="m">{t("shop.cart.note")}: {line.special_instructions}</p> : null}
        {gone ? <p className="bag-out">{t("shop.cart.soldOut")}</p> : null}
        {onEdit && (gone || !dense) ? (
          <button type="button" className="bag-txt" aria-disabled={busy || undefined} aria-label={t("shop.cart.removeItem", { name: line.name })} onClick={() => { if (!busy) onEdit({ op: "remove", line_id: line.line_id }); }}>{t("shop.cart.remove")}</button>
        ) : null}
      </div>
      {onEdit && line.available ? <Quantity line={line} busy={busy} onEdit={onEdit} /> : null}
      <span className="bag-line-p">{formatCents(line.line_subtotal_cents, locale)}</span>
    </li>
  );
}

interface LinesProps { readonly lines: readonly CartLineView[]; readonly busy: boolean; readonly onEdit: Edit | null; readonly dense?: boolean }

export function CartLines({ lines, busy, onEdit, dense = false }: LinesProps) {
  const t = useT();
  return <ul className={dense ? "bag-lines" : "bag-lines roomy"} aria-label={t("bag.lines")}>{lines.map((l) => <Line key={l.line_id} line={l} busy={busy} onEdit={onEdit} dense={dense} />)}</ul>;
}

/** The whole order, with a heading for each person as soon as one dish has a name on it. */
export function CartLinesByPerson({ lines, busy, onEdit, dense = false }: LinesProps) {
  const t = useT();
  const people = [...new Set(lines.map((l) => l.for_person))].sort((a, b) => Number(a !== null) - Number(b !== null)); // your own dishes first
  if (people.every((p) => p === null)) return <CartLines lines={lines} busy={busy} onEdit={onEdit} dense={dense} />;
  return (
    <div>
      {people.map((p) => (
        <section key={p ?? ""} className="bag-who" aria-label={p ? t("group.host.dishesOf", { name: p }) : t("group.host.you")}>
          <p aria-hidden>{p ? t("group.host.dishesOf", { name: p }) : t("group.host.you")}</p>
          <CartLines lines={lines.filter((l) => l.for_person === p)} busy={busy} onEdit={onEdit} dense={dense} />
        </section>
      ))}
    </div>
  );
}
