// What the search answered, in the design's grid of photo cards: loading (the cards' shape, shimmering), nothing found
// (and why, with the next step), failed, or the restaurants with "Show more" while the server has more.
"use client";
import { useT } from "@maple/i18n";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { waitlistHref } from "../waitlist/index.ts";
import { StoreCard, StoreCardSkeleton } from "./StoreCard.tsx";
import type { CardMode } from "./storeCardModel.ts";
import type { SearchState } from "./useStoreSearch.ts";

const PAGE = 10; // one answer's worth of cards (useStoreSearch asks for this many)
/** Cards rise one after another, the design's way; the ninth and later come with the eighth. */
const rise = (n: number) => ({ "--i": Math.min(n % PAGE, 8) }) as CSSProperties;

export function SearchLoading() {
  const t = useT();
  return (
    <div aria-busy="true">
      <p role="status" className="cx-sr">{t("shop.search.loading")}</p>
      <div className="sr-grid">{Array.from({ length: 8 }, (_, n) => <StoreCardSkeleton key={n} />)}</div>
    </div>
  );
}

function Blank({ title, body, children }: { readonly title: string; readonly body: string; readonly children?: ReactNode }) {
  return <div className="blank sr-blank rise"><h2>{title}</h2><p className="m">{body}</p>{children}</div>;
}

export interface SearchResultsProps {
  readonly state: SearchState;
  readonly mode: CardMode;
  readonly onRetry: () => void;
  readonly onMore: () => void;
  readonly loadingMore: boolean;
  /** Set when a filter or search words are on, so "nothing matches" can offer to drop them. */
  readonly onClear: (() => void) | null;
}

function Nothing({ state, mode, onClear }: Pick<SearchResultsProps, "mode" | "onClear"> & { readonly state: Extract<SearchState, { kind: "ready" }> }) {
  const t = useT();
  const why = state.empty ?? "NO_MATCH";
  const title = why === "NO_LIVE_STORES_NEARBY" && state.near ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: state.near }) : t(`shop.search.empty.${why}.title`);
  return (
    <>
      <Blank title={title} body={t(`shop.search.empty.${why}.body`)}>
        {/* The waitlist is outside the customer pages, so it is a plain link (a full load brings its own words). */}
        {why === "NO_LIVE_STORES_NEARBY" ? <a className="btn k press" href={waitlistHref(state.near)}>{t("waitlist.submit")}</a>
          : onClear ? <button type="button" className="btn k press" onClick={onClear}>{t("shop.search.clear")}</button> : null}
      </Blank>
      {state.nearby.length > 0 ? (
        <section className="sr-near" aria-labelledby="sr-near-title">
          <h2 id="sr-near-title">{t("find.nearby")}</h2>
          <ul className="sr-grid">{state.nearby.map((s, n) => <li key={s.store_id}><StoreCard store={s} mode={mode} className="rise" style={rise(n)} /></li>)}</ul>
        </section>
      ) : null}
    </>
  );
}

/** The restaurants, and "Show more" while the server has more. The first card that arrives takes the focus, so a
 * keyboard or screen-reader user carries on from there and not from the top of the page (the button may be gone). */
function Found({ state, mode, onMore, loadingMore }: Pick<SearchResultsProps, "mode" | "onMore" | "loadingMore"> & { readonly state: Extract<SearchState, { kind: "ready" }> }) {
  const t = useT();
  const list = useRef<HTMLUListElement>(null);
  const askedAt = useRef<number | null>(null); // how many cards there were when "Show more" was pressed
  const shown = state.results.length;
  useEffect(() => {
    const from = askedAt.current;
    if (from === null || shown <= from) return;
    askedAt.current = null;
    list.current?.querySelectorAll<HTMLAnchorElement>(":scope > li > a")[from]?.focus({ preventScroll: true });
  }, [shown]);
  return (
    <>
      <ul className="sr-grid" ref={list}>
        {state.results.map((s, n) => <li key={s.store_id}><StoreCard store={s} mode={mode} heading="h2" className="rise" style={rise(n)} /></li>)}
      </ul>
      {state.cursor ? (
        <div className="sr-more">
          <button type="button" className="btn plate press" aria-busy={loadingMore} onClick={() => { askedAt.current = shown; onMore(); }}>
            {loadingMore ? <span className="wb-spin" aria-hidden="true" /> : null}{t("shop.search.more")}
          </button>
        </div>
      ) : null}
    </>
  );
}

export function SearchResults({ state, mode, onRetry, onMore, loadingMore, onClear }: SearchResultsProps) {
  const t = useT();
  if (state.kind === "loading") return <SearchLoading />;
  if (state.kind === "error") {
    return <Blank title={t("shop.search.errorTitle")} body={t("shop.search.errorBody")}><button type="button" className="btn k press" onClick={onRetry}>{t("common.actions.retry")}</button></Blank>;
  }
  if (state.kind !== "ready") return null;
  if (state.results.length === 0) return <Nothing state={state} mode={mode} onClear={onClear} />;
  return <Found state={state} mode={mode} onMore={onMore} loadingMore={loadingMore} />;
}
