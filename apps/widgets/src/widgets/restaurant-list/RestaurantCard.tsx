// One restaurant as a single row button: what it is on the left, how soon food is ready on the right, so a list reads
// down one column. Every field is data: rendered as text, never HTML.
import { formatCents, isCuisine, useLocale, useT } from "@maple/i18n/agent";
import { formatKm } from "../../format/index.ts";
import type { RestaurantCardData } from "../../payloads/index.ts";

const BADGES = ["NEW", "POPULAR", "IN_STORE_PRICES"] as const;

function When({ card }: { readonly card: RestaurantCardData }) {
  const t = useT();
  if (!card.open_now) {
    return (
      <span className="w-tap__side">
        <span className="w-off">{t("agent.widget.closed")}</span>
        {card.opens_at_local && <span className="w-small w-num">{t("agent.widget.opensAt", { time: card.opens_at_local })}</span>}
      </span>
    );
  }
  if (card.pickup_ready_in_min === undefined) return <span className="w-tap__side w-small">{t("agent.widget.openNow")}</span>;
  return (
    <span className="w-tap__side">
      <span className="w-name w-num">{t("agent.widget.minutes", { minutes: card.pickup_ready_in_min })}</span>
      <span className="w-small">{t("agent.widget.pickup")}</span>
    </span>
  );
}

export function RestaurantCard({ card, disabled, sharedPrices, onOpen }: {
  readonly card: RestaurantCardData;
  readonly disabled: boolean;
  /** Every place in the list charges its in-store prices, so the list says it once and the rows don't. */
  readonly sharedPrices: boolean;
  readonly onOpen: (card: RestaurantCardData) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const facts = [
    ...card.cuisines.slice(0, 2).map((c) => (isCuisine(c) ? t(`agent.cuisine.${c}`) : c.replaceAll("_", " "))), ...(card.price_level ? ["$".repeat(card.price_level)] : []),
    t("agent.widget.km", { distance: formatKm(card.distance_km, locale) }),
  ];
  const more = [
    ...(card.service_fee_cents > 0 ? [t("agent.widget.serviceFee", { fee: formatCents(card.service_fee_cents, locale) })] : []),
    ...(card.delivery_available ? [t("agent.widget.delivers")] : []),
    ...(card.open_now && card.closes_at_local ? [t("agent.widget.closesAt", { time: card.closes_at_local })] : []),
    ...BADGES.filter((b) => card.badges.includes(b) && !(sharedPrices && b === "IN_STORE_PRICES")).map((b) => t(`agent.widget.badge.${b}`)),
  ];
  return (
    <button type="button" className="w-tap" disabled={disabled} onClick={() => onOpen(card)}>
      <span className="w-stack">
        <span className="w-name">{card.name}</span>
        <span className="w-small">{facts.join(" · ")}</span>
        {more.length > 0 && <span className="w-small">{more.join(" · ")}</span>}
      </span>
      <When card={card} />
      {card.matched_items && card.matched_items.length > 0 && (
        <span className="w-tap__more">
          {card.matched_items.map((m) => (
            <span key={m.name} className="w-spread"><span>{m.name}</span><span className="w-num">{formatCents(m.price_cents, locale)}</span></span>
          ))}
        </span>
      )}
    </button>
  );
}
