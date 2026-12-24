// Item sheet, drawn in the page flow (not an overlay) so the host's auto-resize keeps it fully visible. Focus moves to
// its heading on open and Escape closes it. The price on "Add" is a preview; the cart response is the truth.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, CloseIcon, Icon, IconButton, Notice, Stepper } from "../../controls/index.ts";
import { useAllergenWords } from "../../format/index.ts";
import type { FullMenuGroup } from "../../payloads/index.ts";
import type { MenuItemModel } from "./menuModel.ts";
import { OptionGroupField } from "./OptionGroupField.tsx";
import { activeGroupKeys, choicesAddAllergens, chosenAllergens, initialSelection, missingGroups, previewCents, toCartOptions, type Selection } from "./optionSelection.ts";
import type { AddRequest } from "./useMenuCart.ts";

interface ItemSheetProps {
  readonly item: MenuItemModel;
  readonly groups: ReadonlyMap<string, FullMenuGroup>;
  readonly busy: boolean;
  readonly error?: ReactNode;
  readonly onClose: () => void;
  readonly onAdd: (req: AddRequest) => void;
}

export function ItemSheet({ item, groups, busy, error, onClose, onAdd }: ItemSheetProps) {
  const t = useT();
  const locale = useLocale();
  const [selection, setSelection] = useState<Selection>(() => initialSelection(item, groups));
  const [quantity, setQuantity] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const active = useMemo(() => activeGroupKeys(item, groups, selection), [item, groups, selection]);
  const missing = useMemo(() => new Set(missingGroups(item, groups, selection)), [item, groups, selection]);
  const canAdd = item.available && item.configurable && missing.size === 0 && !busy;
  const words = useAllergenWords();
  const sum = chosenAllergens(item.allergens, item, groups, selection);
  // A dish that says none doesn't read as none while an option has one or says nothing (S3).
  const none = sum.contains.length === 0 && !sum.not_stated;
  const allergens = none && choicesAddAllergens(item, groups) ? t("agent.widget.allergensByChoice") : words.dish(sum);
  const price = formatCents(previewCents(item, groups, selection, quantity), locale);

  return (
    <section className="w-root" aria-labelledby="w-item-title" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <header className="w-stack">
        <div className="w-head">
          <h2 id="w-item-title" className="w-title" tabIndex={-1} ref={heading}>{item.name}</h2>
          <IconButton label={t("agent.widget.close")} edge onClick={onClose}><Icon icon={CloseIcon} /></IconButton>
        </div>
        {item.description && <p className="w-muted">{item.description}</p>}
        {item.spice > 0 && <p className="w-small">{t("agent.widget.spice", { level: item.spice })}</p>}
        <p className="w-small" role="status">{allergens}</p>
      </header>
      {!item.available && (
        <Notice tone="warning">{t(item.unavailableReason === "NOT_SERVED_NOW" ? "agent.widget.notServedNow" : "agent.widget.soldOut")}</Notice>
      )}
      {active.map((key) => {
        const group = groups.get(key);
        return group ? <OptionGroupField key={key} group={group} selection={selection} onChange={setSelection} missing={missing.has(key)} /> : null;
      })}
      <p className="w-small">{t("agent.widget.allergenNote")}</p>
      {error}
      <div className="w-buy" role="group" aria-label={t("agent.widget.quantity")}>
        <Stepper
          value={quantity} min={1} max={item.maxQty} onChange={setQuantity}
          increaseLabel={t("agent.widget.increase", { name: item.name })} decreaseLabel={t("agent.widget.decrease", { name: item.name })}
        />
        <Button
          variant="primary" busy={busy} disabled={!canAdd}
          onClick={() => onAdd({ itemKey: item.key, quantity, options: toCartOptions(item, groups, selection) })}
        >
          {t("agent.widget.addWithPrice", { price })}
        </Button>
      </div>
    </section>
  );
}
