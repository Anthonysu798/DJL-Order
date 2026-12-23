// Cart lines with their options, quantity stepper and remove. Amounts are the server's line_subtotal_cents.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { Icon, IconButton, RemoveIcon, Stepper } from "../../controls/index.ts";
import type { CartLine } from "../../payloads/index.ts";

interface CartLinesProps {
  readonly lines: readonly CartLine[];
  readonly editable: boolean;
  readonly onQuantity: (line: CartLine, quantity: number) => void;
  readonly onRemove: (line: CartLine) => void;
}

function LineRow({ line, editable, onQuantity, onRemove }: Omit<CartLinesProps, "lines"> & { readonly line: CartLine }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="w-stack w-line">
      <div className="w-spread">
        <span className="w-row__main">
          <span className="w-row__name">{line.name}</span>
          {line.options.length > 0 && <span className="w-row__desc">{line.options.map((o) => o.name).join(", ")}</span>}
          {line.for_person && <span className="w-meta">{line.for_person}</span>}
          {!line.available && <span className="w-meta">{t("agent.widget.unavailable")}</span>}
        </span>
        <span className="w-price">{formatCents(line.line_subtotal_cents, locale)}</span>
      </div>
      <div className="w-spread">
        <Stepper
          value={line.quantity} min={1} max={99} disabled={!editable} onChange={(n) => onQuantity(line, n)}
          increaseLabel={t("agent.widget.increase", { name: line.name })} decreaseLabel={t("agent.widget.decrease", { name: line.name })}
        />
        <IconButton label={t("agent.widget.remove", { name: line.name })} disabled={!editable} onClick={() => onRemove(line)}>
          <Icon icon={RemoveIcon} />
        </IconButton>
      </div>
    </li>
  );
}

export function CartLines({ lines, ...rest }: CartLinesProps) {
  return (
    <ul className="w-list">
      {lines.map((line) => <LineRow key={line.line_id} line={line} {...rest} />)}
    </ul>
  );
}
