// The lines of the cart. Quantity and removal are sent one at a time; the next is possible once the server answered. In a
// group order they stand together per person.
"use client";
import type { CartLineView, CartOperation } from "@maple/contracts";
import { formatCents, formatList, useLocale, useT } from "@maple/i18n";
import { Button, Stepper } from "@maple/ui";
import { useAllergenWords } from "../allergen-words/index.ts";

type Edit = (op: CartOperation) => void;

interface LineProps { readonly line: CartLineView; readonly busy: boolean; /** Null: to read, not to change. */ readonly onEdit: Edit | null }

function Line({ line, busy, onEdit }: LineProps) {
  const t = useT();
  const locale = useLocale();
  const allergens = useAllergenWords().dish(line.allergens);
  const options = formatList(line.options.map((o) => (o.quantity > 1 ? `${o.quantity} × ${o.name}` : o.name)), locale);
  return (
    <li className="flex flex-col gap-3 py-5">
      <div>
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="min-w-0 text-lg leading-6 font-bold break-words text-ink">{line.name}</h2>
          <p className="m-tnum shrink-0 text-[17px] text-ink">{formatCents(line.line_subtotal_cents, locale)}</p>
        </div>
        <div className="pr-10">
          {options ? <p className="mt-0.5 text-sm break-words text-ink-subtle">{options}</p> : null}
          <p className="mt-0.5 text-sm break-words text-ink-subtle">{allergens}</p>
          {line.special_instructions ? <p className="mt-0.5 text-sm break-words text-ink-muted">{t("shop.cart.note")}: {line.special_instructions}</p> : null}
          {onEdit && !line.available ? <p className="mt-1 m-fault">{t("shop.cart.soldOut")}</p> : null}
        </div>
      </div>
      {onEdit ? <div className="flex items-center gap-2">
        {line.available ? (
          <Stepper value={line.quantity} min={1} max={99} disabled={busy} onChange={(quantity) => onEdit({ op: "set_quantity", line_id: line.line_id, quantity })}
            increaseLabel={t("shop.item.more", { name: line.name })} decreaseLabel={t("shop.item.fewer", { name: line.name })} />
        ) : null}
        <Button variant="ghost" shape="key" disabled={busy} aria-label={t("shop.cart.removeItem", { name: line.name })} onClick={() => onEdit({ op: "remove", line_id: line.line_id })}>{t("shop.cart.remove")}</Button>
      </div> : null}
    </li>
  );
}

interface LinesProps { readonly lines: readonly CartLineView[]; readonly busy: boolean; readonly onEdit: Edit | null }

export function CartLines({ lines, busy, onEdit }: LinesProps) {
  return <ul className="divide-y divide-line border-y border-line">{lines.map((l) => <Line key={l.line_id} line={l} busy={busy} onEdit={onEdit} />)}</ul>;
}

/** The whole cart, with a heading for each person as soon as one dish has a name on it. */
export function CartLinesByPerson({ lines, busy, onEdit }: LinesProps) {
  const t = useT();
  const people = [...new Set(lines.map((l) => l.for_person))].sort((a, b) => Number(a !== null) - Number(b !== null)); // your own dishes first
  if (people.every((p) => p === null)) return <CartLines lines={lines} busy={busy} onEdit={onEdit} />;
  return (
    <div className="flex flex-col gap-8">
      {people.map((p) => (
        <section key={p ?? ""} aria-label={p ? t("group.host.dishesOf", { name: p }) : t("group.host.you")}>
          <p aria-hidden className="mb-2 text-sm font-medium break-words text-ink">{p ? t("group.host.dishesOf", { name: p }) : t("group.host.you")}</p>
          <CartLines lines={lines.filter((l) => l.for_person === p)} busy={busy} onEdit={onEdit} />
        </section>
      ))}
    </div>
  );
}
