// What the kitchen makes: allergy banner first (red, labelled, never colour alone), the kitchen note as plain text,
// then the items with their options in the restaurant's own words (specs/08 §4.3, §4.8). Notes and names are
// customer/merchant data: rendered as text nodes only, never as HTML or links (AGENTS §5 untrusted input, RT-003).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { AlertIcon, Icon } from "@maple/ui";
import { itemsByPerson } from "./itemsByPerson.ts";
import { optionAllergenLines } from "./optionAllergens.ts";

export function AllergyBanner({ note }: { readonly note: string | null }) {
  const t = useT();
  return (
    <div className="m-red flex gap-2 rounded-md p-3.5">
      <Icon icon={AlertIcon} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-[15px] font-semibold">{t("board.card.allergy")}</p>
        {note ? <p className="text-[15px] break-words whitespace-pre-line">{note}</p> : null}
        <p className="mt-0.5 text-[13px]">{t("board.card.allergyHint")}</p>
      </div>
    </div>
  );
}

function KitchenNote({ note }: { readonly note: string }) {
  const t = useT();
  return (
    <div className="rounded-md bg-warning-wash p-3.5">
      <p className="text-[13px] font-medium text-warning">{t("board.card.note")}</p>
      <p className="text-[15px] break-words whitespace-pre-line text-ink">{note}</p>
    </div>
  );
}

function CardItem({ item: it }: { readonly item: BoardOrder["items"][number] }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="flex gap-2">
      <span className="m-tnum w-8 shrink-0 font-display text-lg leading-6 font-medium text-ink">{it.quantity}×</span>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] leading-6 font-medium break-words text-ink">{it.name}</p>
        {it.options.length ? <p className="text-sm break-words text-ink-muted">{it.options.join(" · ")}</p> : null}
        {optionAllergenLines(it, t, locale).map((line) => <p key={line} className="text-sm break-words text-ink">{line}</p>)}
        {it.instructions ? <p className="text-sm break-words whitespace-pre-line text-ink-muted">{it.instructions}</p> : null}
      </div>
    </li>
  );
}

export function CardItems({ order }: { readonly order: BoardOrder }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      {order.allergy_flag ? <AllergyBanner note={order.kitchen_note} /> : order.kitchen_note ? <KitchenNote note={order.kitchen_note} /> : null}
      {itemsByPerson(order).map((bag) => (
        <div key={bag.name ?? ""}>
          {bag.name ? <p className="mb-1.5 border-b border-line pb-1 text-[15px] font-semibold break-words text-ink">{t("board.card.forPerson", { name: bag.name })}</p> : null}
          <ul className="flex flex-col gap-2 text-base">{bag.items.map((it) => <CardItem key={it.order_item_id} item={it} />)}</ul>
        </div>
      ))}
      <p className="text-[15px] font-medium text-ink">{t(order.cutlery ? "board.kitchen.cutlery" : "board.kitchen.noCutlery")}</p>
    </div>
  );
}
