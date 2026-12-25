// The foot of the dish sheet: how many, and the button with the price of exactly that. The price is a preview of server
// prices; the cart's answer is what counts (AGENTS §5 Money). A failed add is said right above the button, where the
// eyes already are.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon } from "@maple/ui";
import { DishQty } from "./DishQty.tsx";

interface Props {
  /** The dish, for the labels of the two quantity buttons. */
  readonly name: string;
  readonly quantity: number;
  readonly max: number;
  /** Already formatted for the reader's language. */
  readonly price: string;
  readonly busy: boolean;
  readonly problem: string | null;
  readonly onQuantity: (next: number) => void;
  readonly onAdd: () => void;
}

export function DishFooter({ name, quantity, max, price, busy, problem, onQuantity, onAdd }: Props) {
  const t = useT();
  return (
    <>
      {problem ? <p role="alert" className="alert"><Icon icon={AlertCircleIcon} size={20} className="i" />{problem}</p> : null}
      <div className="dish-f-row">
        <DishQty value={quantity} min={1} max={max} onChange={onQuantity} disabled={busy} groupLabel={t("shop.item.quantity")}
          increaseLabel={t("shop.item.more", { name })} decreaseLabel={t("shop.item.fewer", { name })} />
        <button type="button" className={busy ? "dish-cta busy" : "dish-cta"} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={() => { if (!busy) onAdd(); }}>
          {busy ? <><span className="wb-spin" aria-hidden="true" />{t("shop.item.adding")}</> : (
            <><span className="dish-cta-l">{t("dish.add")}</span><span className="dish-cta-p"><span key={price} className="dish-tk">{price}</span></span></>
          )}
        </button>
      </div>
    </>
  );
}
