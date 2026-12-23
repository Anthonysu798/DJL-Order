// restaurant-list (06 §8) ← search_restaurants. Tapping a card posts "Show me the menu for {slug}" as the user
// (ui/message); the agent then calls get_restaurant_menu. Nothing is fetched by the widget itself. The message carries
// the store slug, never the merchant-written name: a user-role message must not relay merchant text (M8 A11, 14 §3.2).
import { useT } from "@maple/i18n/agent";
import { useState } from "react";
import { EmptyState, Notice } from "../../controls/index.ts";
import type { HostBridge } from "../../host/index.ts";
import type { RestaurantCardData, SearchResult } from "../../payloads/index.ts";
import { RestaurantCard } from "./RestaurantCard.tsx";

const EMPTY_KEY = {
  NO_LIVE_STORES_NEARBY: "agent.widget.emptyNearby",
  ALL_CLOSED: "agent.widget.emptyClosed",
  NO_MATCH: "agent.widget.emptyNoMatch",
} as const;

export function RestaurantListView({ data, bridge }: { readonly data: SearchResult; readonly bridge: HostBridge }) {
  const t = useT();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open(card: RestaurantCardData) {
    setSending(true);
    setFailed(false);
    const sent = await bridge.sendMessage(t("agent.widget.showMenu", { slug: card.store_slug }));
    setSending(false);
    setFailed(!sent);
  }

  return (
    <section className="w-root" aria-labelledby="w-list-title">
      <header className="w-head">
        <h2 id="w-list-title" className="w-title">{data.location_label ? t("agent.widget.near", { place: data.location_label }) : t("agent.widget.nearYou")}</h2>
        {data.approximate && <span className="w-meta">{t("agent.widget.approximate")}</span>}
      </header>
      {data.results.length === 0 ? (
        <EmptyState>{t(data.empty_reason ? EMPTY_KEY[data.empty_reason] : "agent.widget.empty")}</EmptyState>
      ) : (
        <ul className="w-cards">
          {data.results.map((card) => (
            <li key={card.store_slug}><RestaurantCard card={card} disabled={sending} onOpen={(c) => void open(c)} /></li>
          ))}
        </ul>
      )}
      {failed && <Notice tone="danger">{t("agent.widget.error")}</Notice>}
    </section>
  );
}
