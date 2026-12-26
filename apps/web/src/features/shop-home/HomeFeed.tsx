// / (07 UX-001), the home feed of the approved design: food types, filters, order again, the rows and the grid of
// restaurants near the area the visitor chose, and ordering from a chat. Everything listed is what the store search
// answered for that area and for pickup or delivery as chosen in the top bar; the area stays in this tab and never
// reaches the address bar (AGENTS §5). Until an area is chosen (always so on the server, which cannot see it) the page
// is the offer and the one field that asks for a postal code or a city: that is what a search engine reads.
"use client";
import { useT } from "@maple/i18n";
import { Icon, InformationCircleIcon, OfflineIcon } from "@maple/ui";
import { useRef, useState, type CSSProperties, type RefObject } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PlaceForm, type Place } from "../shop-place/index.ts";
import { cuisineName, useStoreSearch, type SearchState } from "../shop-search/index.ts";
import { useCustomer, useShopMode, useShopPlace, type ShopMode } from "../shop-shell/index.ts";
import { AssistantBand, type AssistantLinks } from "./AssistantBand.tsx";
import { CategoryStrip, ChipRow } from "./CategoryStrip.tsx";
import { CuisineRow, QuickRow, RowSkeleton } from "./FeedRows.tsx";
import { CHEAP_LEVEL, chipsOn, cuisinesOf, NO_CHIPS, pickQuery, quickPickups, quickRowShown, type CategoryKey, type FeedChips, type FeedPick, type PastOrder } from "./feedModel.ts";
import { OrderAgainRow } from "./OrderAgainRow.tsx";
import { LIST_TITLE_ID, StoreSection } from "./StoreSection.tsx";
import { useRecentOrders } from "./useReorder.ts";
import "./styles/feed.css";

interface AskProps {
  readonly place: Place | null;
  readonly notFound: boolean;
  /** The food type picked before any area was given, in the reader's words. */
  readonly picked: string | null;
  readonly onPlace: (place: Place) => void;
  readonly form: RefObject<HTMLDivElement | null>;
}

/** No area yet, or one the server could not place: the offer, and the field that asks where to look. */
function AskPlace({ place, notFound, picked, onPlace, form }: AskProps) {
  const t = useT();
  return (
    <section className="fd-ask rise" aria-labelledby="fd-ask-title">
      <h1 id="fd-ask-title">{t("shop.home.title")}</h1>
      <p className="fd-ask-lead">{t("shop.home.lead")}</p>
      <div className="fd-ask-form" ref={form}><PlaceForm onPlace={onPlace} initial={place?.label ?? ""} notFound={notFound} /></div>
      <p className="m fd-ask-picked" role="status">{picked ? t("feed.ask.picked", { food: picked }) : ""}</p>
    </section>
  );
}

interface SectionsProps {
  readonly state: SearchState;
  readonly mode: ShopMode;
  readonly title: string;
  readonly filtered: boolean;
  readonly orders: readonly PastOrder[];
  readonly links: AssistantLinks;
  readonly onCuisine: (tag: string) => void;
  readonly onRetry: () => void;
  readonly onMore: () => void;
  readonly loadingMore: boolean;
  readonly onReset: () => void;
}

/** What follows the chips. Narrowed to a food type or a filter, only the matching restaurants are shown (the design's
 * rule); otherwise the rows come first, and when the search has nothing to show, its message does. */
function Sections({ state, mode, title, filtered, orders, links, onCuisine, onRetry, onMore, loadingMore, onReset }: SectionsProps) {
  const results = state.kind === "ready" ? state.results : [];
  const list = <StoreSection state={state} mode={mode} title={title} onRetry={onRetry} onMore={onMore} loadingMore={loadingMore} onReset={filtered ? onReset : null} />;
  if (filtered) return list;
  if (state.kind !== "loading" && results.length === 0) return <>{list}<OrderAgainRow orders={orders} /><AssistantBand links={links} /></>;
  const quick = mode === "PICKUP" ? quickPickups(results) : [];
  const cuisines = cuisinesOf(results);
  return (
    <>
      <OrderAgainRow orders={orders} />
      {state.kind === "loading" ? <RowSkeleton /> : null}
      {quickRowShown(quick.length, results.length) ? <QuickRow stores={quick} mode={mode} /> : null}
      {cuisines.length >= 2 ? <CuisineRow tags={cuisines} onPick={onCuisine} /> : null}
      <AssistantBand links={links} />
      {list}
    </>
  );
}

export function HomeFeed({ links }: { readonly links: AssistantLinks }) {
  const t = useT();
  const online = useOnline();
  const signedIn = Boolean(useCustomer());
  const { place, setPlace } = useShopPlace();
  const { mode, chosen } = useShopMode();
  const [pick, setPick] = useState<FeedPick | null>(null);
  const [chips, setChips] = useState<FeedChips>(NO_CHIPS);
  const form = useRef<HTMLDivElement>(null);
  const orders = useRecentOrders(signedIn);
  const { state, retry, showMore, loadingMore } = useStoreSearch(place, { query: pickQuery(pick), mode: chosen ? mode : "EITHER", maxPrice: chips.cheap ? CHEAP_LEVEL : null, diets: chips.diets });

  const asking = place === null || state.kind === "unknown-place";
  const what = pick === null ? null : pick.kind === "category" ? t(`feed.cat.${pick.key}`) : cuisineName(t, pick.tag);
  const where = state.kind === "ready" && state.near ? state.near : place?.label ?? null;
  const title = what ? (where ? t("feed.list.near", { what, place: where }) : t("feed.list.nearYou", { what })) : t(chipsOn(chips) ? "feed.list.matching" : "feed.list.all");
  const filtered = pick !== null || chipsOn(chips);
  const reset = () => { setPick(null); setChips(NO_CHIPS); };
  const pickCategory = (key: CategoryKey | null) => {
    setPick(key ? { kind: "category", key } : null);
    if (asking && key) form.current?.querySelector("input")?.focus(); // nothing can be searched yet: on to the field that asks where
  };
  const pickCuisine = (tag: string) => {
    setPick({ kind: "cuisine", tag });
    // The tile that was tapped goes away with its row, so the focus moves to the title of what replaced it.
    window.requestAnimationFrame(() => document.getElementById(LIST_TITLE_ID)?.focus());
  };
  const strip = <CategoryStrip active={pick?.kind === "category" ? pick.key : null} onPick={pickCategory} />;
  return (
    <main id="main" className="main">
      {online ? null : <p className="fd-off" role="status"><Icon icon={OfflineIcon} className="i" />{t("shop.errors.offline")}</p>}
      {asking ? (
        <>
          <AskPlace place={place} notFound={place !== null} picked={what} onPlace={setPlace} form={form} />
          {strip}
          <AssistantBand links={links} />
        </>
      ) : (
        <>
          <h1 className="cx-sr">{t("shop.home.metaTitle")}</h1>
          {strip}
          <ChipRow chips={chips} onChange={setChips} onClear={filtered ? reset : null} />
          <p className="fd-note rise" style={{ "--i": 2 } as CSSProperties}><Icon icon={InformationCircleIcon} className="i s" />{t("shop.home.title")}</p>
          <Sections state={state} mode={mode} title={title} filtered={filtered} orders={orders} links={links} onCuisine={pickCuisine}
            onRetry={() => void retry()} onMore={() => void showMore()} loadingMore={loadingMore} onReset={reset} />
        </>
      )}
    </main>
  );
}
