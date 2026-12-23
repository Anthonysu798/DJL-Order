// /search (07 UX-002): place, filters, results. Loading, empty, error and unknown-place states each say what to do next.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, EmptyState, Panel, SearchIcon, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PlaceForm, readPlace, savePlace, type Place } from "../shop-place/index.ts";
import { waitlistHref } from "../waitlist/index.ts";
import { FilterBar } from "./FilterBar.tsx";
import { filterHref, parseFilters, type Filters } from "./filters.ts";
import { StoreRow } from "./StoreRow.tsx";
import { useStoreSearch, type SearchState } from "./useStoreSearch.ts";

const NO_FILTERS: Filters = { query: "", mode: "EITHER", maxPrice: null, diets: [] };

function Loading() {
  const t = useT();
  return (
    <div aria-busy className="flex flex-col gap-3"><p role="status" className="sr-only">{t("shop.search.loading")}</p>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-md" />)}</div>
  );
}

interface ResultsProps {
  readonly state: SearchState;
  readonly onRetry: () => void;
  readonly onMore: () => void;
  readonly loadingMore: boolean;
  readonly onClear: (() => void) | null;
}

function Results({ state, onRetry, onMore, loadingMore, onClear }: ResultsProps) {
  const t = useT();
  if (state.kind === "loading") return <Loading />;
  if (state.kind === "error") return <Panel><EmptyState icon={AlertIcon} title={t("shop.search.errorTitle")} body={t("shop.search.errorBody")} action={<Button onClick={onRetry}>{t("common.actions.retry")}</Button>} /></Panel>;
  if (state.kind !== "ready") return null;
  if (state.results.length === 0) {
    const why = state.empty ?? "NO_MATCH";
    return <Panel><EmptyState icon={SearchIcon} title={why === "NO_LIVE_STORES_NEARBY" && state.near ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: state.near }) : t(`shop.search.empty.${why}.title`)} body={t(`shop.search.empty.${why}.body`)} action={why === "NO_LIVE_STORES_NEARBY" ? <Link href={waitlistHref(state.near)} className="inline-flex min-h-11 items-center text-[15px] font-medium text-ink underline underline-offset-4">{t("waitlist.submit")}</Link>
      : onClear ? <Button onClick={onClear}>{t("shop.search.clear")}</Button> : undefined} /></Panel>;
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-line border-t border-line">{state.results.map((s) => <StoreRow key={s.store_id} store={s} />)}</ul>
      {state.cursor ? <Button className="self-center" busy={loadingMore} onClick={onMore}>{t("shop.search.more")}</Button> : null}
    </div>
  );
}

export function SearchView() {
  const t = useT();
  const online = useOnline();
  const params = useSearchParams();
  const filters = useMemo(() => parseFilters(new URLSearchParams(params.toString())), [params]);
  const [place, setPlace] = useState<Place | null | undefined>(undefined); // undefined until this tab's place is read
  const [moving, setMoving] = useState(false);
  useEffect(() => { setPlace(readPlace()); }, []);
  const { state, retry, showMore, loadingMore } = useStoreSearch(place ?? null, filters);

  const apply = (next: Filters) => window.history.pushState(null, "", filterHref(next));
  const choose = (next: Place) => { savePlace(next); setPlace(next); setMoving(false); };
  const asking = place === null || moving || state.kind === "unknown-place";
  const where = state.kind === "ready" ? state.near : place?.label ?? null;
  const count = state.kind === "ready" ? t(state.cursor ? "shop.search.countMore" : "shop.search.count", { count: state.results.length }) : "";
  const filtered = filterHref(filters) !== "/search";
  return (
    <main id="main" className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-6 pb-32 sm:px-6 sm:py-12 sm:pb-32 lg:px-8">
      {!online ? <Banner tone="offline">{t("shop.errors.offline")}</Banner> : null}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 font-display text-[32px] leading-[1.1] font-medium tracking-[-0.02em] sm:text-[44px]">
          <h1 className="text-ink">{t("shop.search.title")}</h1>
          {place ? <p className="text-ink-subtle">{where ? t("shop.search.near", { place: where }) : t("shop.place.current")}</p> : null}
        </div>
        {place && !asking ? <Button variant="ghost" flush="start" onClick={() => setMoving(true)}>{t("shop.place.change")}</Button> : null}
      </div>
      {place === undefined ? <Loading /> : asking ? (
        <Panel title={t("shop.search.whereTitle")} bodyClassName="max-w-[560px]"><PlaceForm onPlace={choose} initial={place?.label ?? ""} notFound={!moving && state.kind === "unknown-place"} /></Panel>
      ) : (
        <>
          <FilterBar filters={filters} onChange={apply} />
          <section aria-label={t("shop.search.title")} className="flex flex-col gap-3">
            <p role="status" className="m-tnum min-h-5 text-sm text-ink-subtle">{count}</p>
            <Results state={state} onRetry={() => void retry()} onMore={() => void showMore()} loadingMore={loadingMore} onClear={filtered ? () => apply(NO_FILTERS) : null} />
          </section>
        </>
      )}
    </main>
  );
}
