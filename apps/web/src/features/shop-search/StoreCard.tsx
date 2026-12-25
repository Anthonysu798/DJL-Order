// One restaurant as a photo card (the design's .rc): the cover, how soon, then the logo, the name, what it cooks, how far,
// whether it is open and the other way to get the food. It states only what the search answered. Most restaurants have
// no photo yet, so the cover falls back to a picture of their kind of food on the grey plate, and the logo to an initial.
// The whole card is one link to the menu.
"use client";
import type { SearchResult } from "@maple/contracts";
import { formatCents, formatClock, formatList, useLocale, useT, type Locale } from "@maple/i18n";
import { Clock01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ShopPhoto, shopPhotoSrc } from "../shop-photo/index.ts";
import { cuisineName } from "./filters.ts";
import { cardTimes, cuisineImage, initialOf, type CardChip, type CardExtra, type CardMode } from "./storeCardModel.ts";
import "./styles/card.css";

export interface StoreCardProps {
  readonly store: SearchResult;
  /** What the customer asked for in the top bar: the card leads with that way's time. */
  readonly mode: CardMode;
  /** The level of the name's heading: h3 under a section title (the default), h2 right under the page title. */
  readonly heading?: "h2" | "h3";
  readonly className?: string;
  /** For the staggered entrance: pass `{ "--i": n }` with the kit's `rise` class. */
  readonly style?: CSSProperties;
}

/** "21:30" on the restaurant's own clock, written the reader's way. */
const wallClock = (hhmm: string, locale: Locale) => (/^\d{2}:\d{2}$/.test(hhmm) ? formatClock(`1970-01-01T${hhmm}:00Z`, locale, "UTC") : hhmm);

function Cover({ store }: { readonly store: SearchResult }) {
  if (shopPhotoSrc(store.cover_image_url)) {
    return <ShopPhoto src={store.cover_image_url} alt="" width={640} height={360} sizes="(max-width: 760px) 100vw, 400px" className="rc-img" />;
  }
  const picture = cuisineImage(store.cuisines);
  return (
    <span className="sc-fb" aria-hidden="true">
      {picture ? <img src={picture} alt="" width={256} height={256} loading="lazy" decoding="async" draggable={false} /> : <b>{initialOf(store.name)}</b>}
    </span>
  );
}

/** The pill on the photo. The short form is what is seen; a screen reader hears which way the time is for. */
function TimePill({ chip }: { readonly chip: CardChip }) {
  const t = useT();
  const words = chip.kind === "pickup" ? t("shop.search.pickup") : chip.kind === "delivery" ? t("shop.search.delivery")
    : chip.kind === "pickupOnly" ? t("find.card.pickupOnly") : chip.kind === "deliveryOnly" ? t("find.card.deliveryOnly") : null;
  if (words) return <span className="rc-eta">{words}</span>;
  const [seen, heard] = chip.kind === "minutes"
    ? [t("find.card.minutes", { minutes: chip.minutes }), t("shop.search.pickupReady", { minutes: chip.minutes })]
    : chip.kind === "range" ? [t("find.card.range", { low: chip.low, high: chip.high }), t("shop.search.deliveryEta", { low: chip.low, high: chip.high })] : ["", ""];
  return <span className="rc-eta"><Icon icon={Clock01Icon} className="i s" /><span aria-hidden="true">{seen}</span><span className="cx-sr">{heard}</span></span>;
}

function useExtraWords(extra: CardExtra | null): string | null {
  const t = useT();
  const locale = useLocale();
  if (!extra) return null;
  switch (extra.kind) {
    case "deliveryEta": return t("shop.search.deliveryEta", { low: extra.low, high: extra.high });
    case "pickupIn": return t("shop.search.pickupReady", { minutes: extra.minutes });
    case "fee": return t("find.card.fee", { fee: extra.low === extra.high ? formatCents(extra.low, locale) : t("shop.search.deliveryFee", { low: formatCents(extra.low, locale), high: formatCents(extra.high, locale) }) });
    case "pickup": return t("shop.search.pickup");
    case "delivery": return t("shop.search.delivery");
    case "pickupOnly": return t("find.card.pickupOnly");
  }
}

export function StoreCard({ store, mode, heading: Name = "h3", className, style }: StoreCardProps) {
  const t = useT();
  const locale = useLocale();
  const { chip, extra } = cardTimes(store, mode);
  const other = useExtraWords(extra);
  const closed = !store.open_now;
  const price = store.price_level ? <span role="img" aria-label={t("shop.search.priceLevel", { level: store.price_level })}>{"$".repeat(store.price_level)}</span> : null;
  const facts: ReactNode[] = [...store.cuisines.slice(0, 2).map((c) => cuisineName(t, c)), price, t("shop.search.distance", { km: store.distance_km })].filter((fact) => fact !== null);
  const status = closed ? t("shop.search.closed") : store.closes_at_local ? t("shop.search.openUntil", { time: wallClock(store.closes_at_local, locale) }) : t("shop.search.open");
  const dishes = store.matched_items?.map((i) => i.name) ?? [];
  return (
    <Link href={`/s/${store.slug}`} className={["rc sc", closed ? "closed" : "", className ?? ""].filter(Boolean).join(" ")} style={style}>
      <div className="rc-ph">
        <Cover store={store} />
        {closed && store.opens_at_local ? <span className="rc-tag">{t("shop.search.opensAt", { time: wallClock(store.opens_at_local, locale) })}</span> : null}
        {chip ? <TimePill chip={chip} /> : null}
      </div>
      <div className="rc-b">
        {shopPhotoSrc(store.logo_url)
          ? <ShopPhoto src={store.logo_url} alt="" width={40} height={40} className="rc-logo" />
          : <span className="rc-logo sc-ini" aria-hidden="true">{initialOf(store.name)}</span>}
        <div className="sc-tx">
          <Name>{store.name}</Name>
          <p className="m">{facts.map((fact, n) => <span key={n}>{n > 0 ? " · " : null}{fact}</span>)}</p>
          <p className="st"><span className={closed ? "dot off" : "dot"} />{status}{other ? <><span className="sep" aria-hidden="true">·</span><span className="m">{other}</span></> : null}</p>
          {dishes.length > 0 ? <p className="m sc-hit">{t("shop.search.matches", { items: formatList(dishes, locale) })}</p> : null}
        </div>
      </div>
    </Link>
  );
}

/** The card's shape while the search is on its way. Hidden from screen readers: the list around it says it is loading. */
export function StoreCardSkeleton() {
  return (
    <div className="rc sc-sk" aria-hidden="true">
      <span className="sk sc-sk-ph" />
      <div className="rc-b">
        <span className="sk c sc-sk-logo" />
        <div className="sc-tx"><span className="sk t sc-sk-a" /><span className="sk t sc-sk-b" /><span className="sk t sc-sk-c" /></div>
      </div>
    </div>
  );
}
