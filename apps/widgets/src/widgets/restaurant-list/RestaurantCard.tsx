// One restaurant as a single button (whole card is the target). Every field is data: rendered as text, never HTML.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { formatKm } from "../../format/index.ts";
import type { RestaurantCardData } from "../../payloads/index.ts";

const KNOWN_BADGES = new Set(["IN_STORE_PRICES", "NEW", "POPULAR"]);
type Badge = "IN_STORE_PRICES" | "NEW" | "POPULAR";

function isBadge(b: string): b is Badge {
  return KNOWN_BADGES.has(b);
}

export function RestaurantCard({ card, disabled, onOpen }: {
  readonly card: RestaurantCardData;
  readonly disabled: boolean;
  readonly onOpen: (card: RestaurantCardData) => void;
}) {
  const t = useT();
  const locale = useLocale();
  return (
    <button type="button" className="w-card" disabled={disabled} onClick={() => onOpen(card)}>
      <span className="w-card__name">{card.name}</span>
      {card.cuisines.length > 0 && <span className="w-muted">{card.cuisines.join(" · ")}</span>}
      <span className="w-inline">
        <span className="w-status">
          <span className={`w-dot ${card.open_now ? "w-dot--open" : "w-dot--closed"}`} aria-hidden="true" />
          {card.open_now ? t("agent.widget.openNow") : t("agent.widget.closed")}
        </span>
        {card.open_now && card.closes_at_local && <span className="w-meta">{t("agent.widget.closesAt", { time: card.closes_at_local })}</span>}
      </span>
      <span className="w-inline w-meta w-tnum">
        {card.pickup_ready_in_min !== undefined && <span>{t("agent.widget.readyIn", { minutes: card.pickup_ready_in_min })}</span>}
        <span>{t("agent.widget.km", { distance: formatKm(card.distance_km, locale) })}</span>
        {card.delivery_available && <span>{t("agent.widget.delivers")}</span>}
        <span>{card.city}</span>
      </span>
      {card.badges.some(isBadge) && (
        <span className="w-inline">
          {card.badges.filter(isBadge).map((b) => <span key={b} className="w-tag">{t(`agent.widget.badge.${b}`)}</span>)}
        </span>
      )}
      {card.matched_items && card.matched_items.length > 0 && (
        <span className="w-stack">
          {card.matched_items.map((m) => (
            <span key={m.name} className="w-spread w-muted">
              <span>{m.name}</span>
              <span className="w-price">{formatCents(m.price_cents, locale)}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}
