// What the kitchen makes: allergy banner first (red, labelled, never colour alone), the kitchen note as plain text,
// then the items with their options in the restaurant's own words (specs/08 §4.3, §4.8). Notes and names are
// customer/merchant data: rendered as text nodes only, never as HTML or links (AGENTS §5 untrusted input, RT-003).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Icon } from "@maple/ui";

export function AllergyBanner({ note }: { readonly note: string | null }) {
  const t = useT();
  return (
    <div className="flex gap-2 rounded-sm bg-danger-wash p-3">
      <Icon icon={AlertIcon} className="mt-0.5 shrink-0 text-danger" />
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-danger">{t("board.card.allergy")}</p>
        {note ? <p className="text-[15px] break-words whitespace-pre-line text-ink">{note}</p> : null}
        <p className="mt-0.5 text-[13px] text-ink-muted">{t("board.card.allergyHint")}</p>
      </div>
    </div>
  );
}

function KitchenNote({ note }: { readonly note: string }) {
  const t = useT();
  return (
    <div className="rounded-sm bg-warning-wash p-3">
      <p className="text-[13px] font-medium text-warning">{t("board.card.note")}</p>
      <p className="text-[15px] break-words whitespace-pre-line text-ink">{note}</p>
    </div>
  );
}

export function CardItems({ order }: { readonly order: BoardOrder }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      {order.allergy_flag ? <AllergyBanner note={order.kitchen_note} /> : order.kitchen_note ? <KitchenNote note={order.kitchen_note} /> : null}
      <ul className="flex flex-col gap-2 text-base">
        {order.items.map((it) => (
          <li key={it.order_item_id} className="flex gap-2">
            <span className="m-tnum w-8 shrink-0 font-display text-lg leading-6 font-medium text-ink">{it.quantity}×</span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] leading-6 font-medium break-words text-ink">{it.name}</p>
              {it.options.length ? <p className="text-sm break-words text-ink-muted">{it.options.join(" · ")}</p> : null}
              {it.instructions ? <p className="text-sm break-words whitespace-pre-line text-ink-muted">{it.instructions}</p> : null}
              {it.for_person ? <p className="text-[13px] text-ink-subtle">{t("board.card.forPerson", { name: it.for_person })}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
