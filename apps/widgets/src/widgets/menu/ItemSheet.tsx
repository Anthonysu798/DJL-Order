// Item sheet, drawn in the page flow (not an overlay) so the host's auto-resize keeps it fully visible. Focus moves to
// its heading on open and Escape closes it. The price on "Add" is a preview; the cart response is the truth.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackIcon, Button, Icon, IconButton, Notice, Stepper } from "../../controls/index.ts";
import type { FullMenuGroup } from "../../payloads/index.ts";
import type { MenuItemModel } from "./menuModel.ts";
import { OptionGroupField } from "./OptionGroupField.tsx";
import { activeGroupKeys, initialSelection, missingGroups, previewCents, toCartOptions, type Selection } from "./optionSelection.ts";
import type { AddRequest } from "./useMenuCart.ts";

interface ItemSheetProps {
  readonly item: MenuItemModel;
  readonly groups: ReadonlyMap<string, FullMenuGroup>;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onAdd: (req: AddRequest) => void;
}

export function ItemSheet({ item, groups, busy, onClose, onAdd }: ItemSheetProps) {
  const t = useT();
  const locale = useLocale();
  const [selection, setSelection] = useState<Selection>(() => initialSelection(item, groups));
  const [quantity, setQuantity] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const active = useMemo(() => activeGroupKeys(item, groups, selection), [item, groups, selection]);
  const missing = useMemo(() => new Set(missingGroups(item, groups, selection)), [item, groups, selection]);
  const canAdd = item.available && item.configurable && missing.size === 0 && !busy;
  const price = formatCents(previewCents(item, groups, selection, quantity), locale);

  return (
    <section className="w-root" aria-labelledby="w-item-title" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="w-spread">
        <h2 id="w-item-title" className="w-title w-title--big" tabIndex={-1} ref={heading}>{item.name}</h2>
        <IconButton label={t("agent.widget.close")} onClick={onClose}><Icon icon={BackIcon} /></IconButton>
      </div>
      {item.description && <p className="w-muted">{item.description}</p>}
      {!item.available && (
        <Notice tone="warning">{t(item.unavailableReason === "NOT_SERVED_NOW" ? "agent.widget.notServedNow" : "agent.widget.soldOut")}</Notice>
      )}
      {active.map((key) => {
        const group = groups.get(key);
        return group ? <OptionGroupField key={key} group={group} selection={selection} onChange={setSelection} missing={missing.has(key)} /> : null;
      })}
      <div className="w-spread">
        <span className="w-meta">{t("agent.widget.quantity")}</span>
        <Stepper
          value={quantity} min={1} max={item.maxQty} onChange={setQuantity}
          increaseLabel={t("agent.widget.increase", { name: item.name })} decreaseLabel={t("agent.widget.decrease", { name: item.name })}
        />
      </div>
      <Button
        variant="primary" block busy={busy} disabled={!canAdd}
        onClick={() => onAdd({ itemKey: item.key, quantity, options: toCartOptions(item, groups, selection) })}
      >
        {t("agent.widget.addWithPrice", { price })}
      </Button>
    </section>
  );
}
