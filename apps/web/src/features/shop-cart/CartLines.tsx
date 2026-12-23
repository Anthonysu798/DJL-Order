// The lines of the cart. Quantity and removal are sent one at a time; the next is possible once the server answered.
"use client";
import type { CartLineView, CartOperation } from "@maple/contracts";
import { formatCents, formatList, useLocale, useT } from "@maple/i18n";
import { Button, Stepper } from "@maple/ui";

type Edit = (op: CartOperation) => void;

function Line({ line, busy, onEdit }: { readonly line: CartLineView; readonly busy: boolean; readonly onEdit: Edit }) {
  const t = useT();
  const locale = useLocale();
  const options = formatList(line.options.map((o) => (o.quantity > 1 ? `${o.quantity} × ${o.name}` : o.name)), locale);
  return (
    <li className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
      <div>
        <div className="flex items-baseline gap-2">
          <h2 className="m-leader font-display text-xl font-medium break-words text-ink">{line.name}</h2>
          <p className="m-tnum shrink-0 text-[17px] text-ink">{formatCents(line.line_subtotal_cents, locale)}</p>
        </div>
        <div className="pr-10">
          {options ? <p className="mt-0.5 text-sm break-words text-ink-subtle">{options}</p> : null}
          {line.special_instructions ? <p className="mt-0.5 text-sm break-words text-ink-muted">{t("shop.cart.note")}: {line.special_instructions}</p> : null}
          {!line.available ? <p className="mt-1 text-sm text-danger">{t("shop.cart.soldOut")}</p> : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {line.available ? (
          <Stepper value={line.quantity} min={1} max={99} disabled={busy} onChange={(quantity) => onEdit({ op: "set_quantity", line_id: line.line_id, quantity })}
            increaseLabel={t("shop.item.more", { name: line.name })} decreaseLabel={t("shop.item.fewer", { name: line.name })} />
        ) : null}
        <Button variant="ghost" disabled={busy} aria-label={t("shop.cart.removeItem", { name: line.name })} onClick={() => onEdit({ op: "remove", line_id: line.line_id })}>{t("shop.cart.remove")}</Button>
      </div>
    </li>
  );
}

export function CartLines({ lines, busy, onEdit }: { readonly lines: readonly CartLineView[]; readonly busy: boolean; readonly onEdit: Edit }) {
  return <ul className="divide-y divide-line">{lines.map((l) => <Line key={l.line_id} line={l} busy={busy} onEdit={onEdit} />)}</ul>;
}
