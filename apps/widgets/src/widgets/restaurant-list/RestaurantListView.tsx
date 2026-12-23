// restaurant-list (06 §8) ← search_restaurants. Tapping a card posts "Show me the menu for {slug}" as the user
// (ui/message); the agent then calls get_restaurant_menu. Nothing is fetched by the widget itself. The message carries
// the store slug, never the merchant-written name: a user-role message must not relay merchant text (M8 A11, 14 §3.2).
import { useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, EmptyState, Notice } from "../../controls/index.ts";
import type { HostBridge } from "../../host/index.ts";
import type { RestaurantCardData, SearchResult } from "../../payloads/index.ts";
import { RestaurantCard } from "./RestaurantCard.tsx";

const EMPTY_KEY = {
  NO_LIVE_STORES_NEARBY: "agent.widget.emptyNearby",
  ALL_CLOSED: "agent.widget.emptyClosed",
  NO_MATCH: "agent.widget.emptyNoMatch",
} as const;

/** A chat card stays short: the rest is one tap away. */
const SHOWN = 4;

function Places({ cards, disabled, onOpen }: { readonly cards: readonly RestaurantCardData[]; readonly disabled: boolean; readonly onOpen: (card: RestaurantCardData) => void }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const sharedPrices = cards.every((c) => c.badges.includes("IN_STORE_PRICES"));
  const hidden = all ? 0 : Math.max(0, cards.length - SHOWN);
  return (
    <>
      <ul className="w-list">
        {cards.slice(0, cards.length - hidden).map((card) => (
          <li key={card.store_slug}><RestaurantCard card={card} disabled={disabled} sharedPrices={sharedPrices} onOpen={onOpen} /></li>
        ))}
      </ul>
      {hidden > 0 && <Button onClick={() => setAll(true)}>{t("agent.widget.showMore", { count: hidden })}</Button>}
      {sharedPrices && <p className="w-small">{t("agent.quote.pricePromise")}</p>}
    </>
  );
}

export function RestaurantListView({ data, bridge }: { readonly data: SearchResult; readonly bridge: HostBridge }) {
  const t = useT();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const instead = data.results.length === 0 ? data.nearby_open ?? [] : [];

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
        {data.approximate && <span className="w-small">{t("agent.widget.approximate")}</span>}
      </header>
      {data.results.length === 0
        ? <EmptyState>{t(data.empty_reason ? EMPTY_KEY[data.empty_reason] : "agent.widget.empty")}</EmptyState>
        : <Places cards={data.results} disabled={sending} onOpen={(c) => void open(c)} />}
      {instead.length > 0 && (
        <div className="w-section">
          <h3 className="w-section__title">{t("agent.widget.nearbyOpen")}</h3>
          <Places cards={instead} disabled={sending} onOpen={(c) => void open(c)} />
        </div>
      )}
      {failed && <Notice tone="danger">{t("agent.widget.error")}</Notice>}
    </section>
  );
}
