// /search (07 UX-002): place, filters, results. Loading, empty, error and unknown-place states each say what to do next.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, Blank, Button, buttonVariants, Notice, SearchIcon, Section, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PAGE_TITLE, PLAIN_WIDTH } from "../plain-page/index.ts";
import { PlaceForm, readPlace, savePlace, type Place } from "../shop-place/index.ts";
import { waitlistHref } from "../waitlist/index.ts";
import { FilterBar, SearchWords } from "./FilterBar.tsx";
import { filterHref, parseFilters, type Filters } from "./filters.ts";
import { StoreRow } from "./StoreRow.tsx";
import { useStoreSearch, type SearchState } from "./useStoreSearch.ts";

const NO_FILTERS: Filters = { query: "", mode: "EITHER", maxPrice: null, diets: [] };

function Loading() {
  const t = useT();
  return (
    <div aria-busy className="flex flex-col gap-6 border-t border-line py-6"><p role="status" className="sr-only">{t("shop.search.loading")}</p>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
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
  if (state.kind === "error") return <div className="border-t border-line"><Blank icon={AlertIcon} title={t("shop.search.errorTitle")} body={t("shop.search.errorBody")} action={<Button shape="key" onClick={onRetry}>{t("common.actions.retry")}</Button>} /></div>;
  if (state.kind !== "ready") return null;
  if (state.results.length === 0) {
    const why = state.empty ?? "NO_MATCH";
    return <div className="border-t border-line"><Blank icon={SearchIcon} title={why === "NO_LIVE_STORES_NEARBY" && state.near ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: state.near }) : t(`shop.search.empty.${why}.title`)} body={t(`shop.search.empty.${why}.body`)} action={why === "NO_LIVE_STORES_NEARBY" ? <Link href={waitlistHref(state.near)} className={buttonVariants({ shape: "key" })}>{t("waitlist.submit")}</Link>
      : onClear ? <Button shape="key" onClick={onClear}>{t("shop.search.clear")}</Button> : undefined} /></div>;
  }
  return (
    <div className="flex flex-col gap-6">
      <ul className="divide-y divide-line border-y border-line">{state.results.map((s) => <StoreRow key={s.store_id} store={s} />)}</ul>
      {state.cursor ? <Button shape="key" className="self-start" busy={loadingMore} onClick={onMore}>{t("shop.search.more")}</Button> : null}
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
    <main id="main" className={`${PLAIN_WIDTH} flex-1 pt-8 pb-32 sm:pt-12`}>
      {!online ? <Notice tone="offline" className="mb-6">{t("shop.errors.offline")}</Notice> : null}
      <h1 className={PAGE_TITLE}>{t("shop.search.title")}</h1>
      {place ? (
        <div className="mt-1 flex min-h-11 flex-wrap items-center gap-x-4 text-base text-ink-muted">
          <p>{where ? t("shop.search.near", { place: where }) : t("shop.place.current")}</p>
          {asking ? null : <Button variant="ghost" shape="key" className="px-0 text-ink underline decoration-line-strong underline-offset-4 hover:bg-transparent hover:decoration-ink" onClick={() => setMoving(true)}>{t("shop.place.change")}</Button>}
        </div>
      ) : null}
      {place === undefined ? <div className="mt-6"><Loading /></div> : asking ? (
        <Section title={t("shop.search.whereTitle")} className="mt-6 max-w-[600px]"><PlaceForm onPlace={choose} initial={place?.label ?? ""} notFound={!moving && state.kind === "unknown-place"} /></Section>
      ) : (
        <div className="mt-4 grid gap-x-12 gap-y-4 md:grid-cols-[208px_minmax(0,1fr)] md:grid-rows-[auto_1fr]">
          <div className="min-w-0 md:col-start-2"><SearchWords filters={filters} onChange={apply} /></div>
          <div className="min-w-0 md:col-start-1 md:row-span-2 md:row-start-1"><FilterBar filters={filters} onChange={apply} /></div>
          <section aria-label={t("shop.search.title")} className="min-w-0 md:col-start-2">
            <p role="status" className="m-tnum min-h-8 text-sm text-ink-subtle">{count}</p>
            <Results state={state} onRetry={() => void retry()} onMore={() => void showMore()} loadingMore={loadingMore} onClear={filtered ? () => apply(NO_FILTERS) : null} />
          </section>
        </div>
      )}
    </main>
  );
}
