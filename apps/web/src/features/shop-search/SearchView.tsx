// /search (07 UX-002) in the new look. The words come from ?q= (the top bar's search box writes it), pickup or delivery
// and the area from the top bar (features/shop-shell), the filters and the sort from the address so a search can be
// reloaded or shared. The area never goes in the address (AGENTS §5). Every state says what to do next: no area yet,
// loading, an area the server cannot place, nothing found, failed, offline.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Icon, InformationCircleIcon, OfflineIcon } from "@maple/ui";
import { useSearchParams } from "next/navigation";
import { useId, useLayoutEffect, useMemo, useSyncExternalStore, type CSSProperties } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PlaceForm, type Place } from "../shop-place/index.ts";
import { refreshShopPlace, useShopMode, useShopPlace } from "../shop-shell/index.ts";
import { FilterChips, SortSwitch } from "./FilterChips.tsx";
import { filterHref, NO_FILTERS, parseFilters, type Filters } from "./filters.ts";
import { SearchLoading, SearchResults } from "./SearchResults.tsx";
import { feeNote } from "./storeCardModel.ts";
import { useStoreSearch, type SearchState } from "./useStoreSearch.ts";
import "./styles/search.css";

const never = () => () => undefined;
/** False on the server and while the page wakes up: the area lives in this tab, so until then nobody knows if there is one. */
const useAwake = () => useSyncExternalStore(never, () => true, () => false);

/** The address with new filters, on the path the page already has (a language prefix stays). */
const apply = (next: Filters) => window.history.pushState(null, "", window.location.pathname + filterHref(next).slice("/search".length));

const PLATES = ["pizza", "bubble-tea", "dumplings"] as const;

function Where({ place, notFound, onPlace }: { readonly place: Place | null; readonly notFound: boolean; readonly onPlace: (place: Place) => void }) {
  const t = useT();
  const id = useId();
  return (
    <section className="sr-where rise" aria-labelledby={id}>
      <div className="sr-plates" aria-hidden="true">
        {PLATES.map((file) => <img key={file} src={`/shop/categories/${file}.png`} alt="" width={64} height={64} decoding="async" draggable={false} />)}
      </div>
      <h1 id={id}>{t("shop.search.whereTitle")}</h1>
      <p>{t("frame.place.lead")}</p>
      <PlaceForm onPlace={onPlace} initial={place?.label ?? ""} notFound={notFound} />
    </section>
  );
}

/** Our fee is per restaurant and can be nothing, so the line is written from the restaurants on the page. */
function FeeLine({ state }: { readonly state: SearchState }) {
  const t = useT();
  const locale = useLocale();
  const note = state.kind === "ready" ? feeNote(state.results) : null;
  if (!note) return null;
  return (
    <p className="sr-note rise" style={{ "--i": 1 } as CSSProperties}>
      <Icon icon={InformationCircleIcon} className="i s" />
      {note.kind === "none" ? t("find.note.none") : t(`find.note.${note.kind}`, { fee: formatCents(note.cents, locale) })}
    </p>
  );
}

function useTitle(filters: Filters, near: string | null): string {
  const t = useT();
  if (filters.query) return near ? t("find.heading.queryNear", { query: filters.query, place: near }) : t("find.heading.queryNearYou", { query: filters.query });
  return near ? t("find.heading.near", { place: near }) : t("find.heading.nearYou");
}

export function SearchView() {
  const t = useT();
  const online = useOnline();
  const awake = useAwake();
  const titleId = useId();
  const params = useSearchParams();
  const filters = useMemo(() => parseFilters(new URLSearchParams(params.toString())), [params]);
  const { mode } = useShopMode();
  const { place, setPlace } = useShopPlace();
  // A page that saved the area by itself and came here (the home page's form did) is heard before the first paint.
  useLayoutEffect(() => { refreshShopPlace(); }, []);
  const { state, retry, showMore, loadingMore } = useStoreSearch(place, filters);

  const asking = place === null || state.kind === "unknown-place";
  const title = useTitle(filters, state.kind === "ready" ? state.near : place?.label ?? null);
  const count = state.kind === "ready" && state.results.length > 0 ? t(state.cursor ? "shop.search.countMore" : "shop.search.count", { count: state.results.length }) : "";
  const clear = filterHref(filters) !== "/search" ? () => apply(NO_FILTERS) : null;
  return (
    <main id="main" className="main">
      {!online ? <p className="sr-off" role="status"><Icon icon={OfflineIcon} className="i" />{t("shop.errors.offline")}</p> : null}
      {!awake ? <div className="sec"><SearchLoading /></div> : asking ? (
        <Where place={place} notFound={state.kind === "unknown-place"} onPlace={setPlace} />
      ) : (
        <>
          <FilterChips filters={filters} mode={mode} onChange={apply} onClear={clear} />
          <FeeLine state={state} />
          <section className="sec" aria-labelledby={titleId}>
            <div className="sec-h sr-head">
              <h1 id={titleId}>{title}</h1>
              <span className="m sr-count" role="status">{count}</span>
              <SortSwitch filters={filters} onChange={apply} />
            </div>
            <SearchResults state={state} mode={mode} onRetry={() => void retry()} onMore={() => void showMore()} loadingMore={loadingMore} onClear={clear} />
          </section>
        </>
      )}
    </main>
  );
}
