// The grid of restaurants at the foot of the feed, in every state the search can be in: on its way (the cards' shape,
// shimmering), failed, nothing here and why, or the restaurants with "Show more" while the server has more. The count
// beside the title is what is on the page: the search gives no total, so with more to come it says "First 10".
"use client";
import { useT } from "@maple/i18n";
import type { CSSProperties, ReactNode } from "react";
import { StoreCard, StoreCardSkeleton, type SearchState } from "../shop-search/index.ts";
import type { ShopMode } from "../shop-shell/index.ts";
import { waitlistHref } from "../waitlist/index.ts";

/** The id of the section's title: the feed moves the focus here after a cuisine tile (which then goes away) is picked. */
export const LIST_TITLE_ID = "fd-list-title";
const PAGE = 10; // one answer's worth of cards
/** Cards rise one after another, the design's way; the ninth and later come with the eighth. */
const rise = (n: number) => ({ "--i": Math.min(n % PAGE, 8) }) as CSSProperties;

type Ready = Extract<SearchState, { kind: "ready" }>;

function Blank({ title, body, children }: { readonly title: string; readonly body: string; readonly children?: ReactNode }) {
  return <div className="blank fd-blank rise"><h3>{title}</h3><p>{body}</p>{children}</div>;
}

function Nothing({ state, mode, onReset }: { readonly state: Ready; readonly mode: ShopMode; readonly onReset: (() => void) | null }) {
  const t = useT();
  const why = state.empty ?? "NO_MATCH";
  const here = why === "NO_LIVE_STORES_NEARBY";
  const title = here && state.near ? t("shop.search.empty.NO_LIVE_STORES_NEARBY.titleIn", { place: state.near }) : t(`shop.search.empty.${why}.title`);
  return (
    <>
      <Blank title={title} body={why === "NO_MATCH" && onReset ? t("feed.empty.body") : t(`shop.search.empty.${why}.body`)}>
        {/* The waitlist is outside the customer pages, so it is a plain link (a full load brings its own words). */}
        {here ? <a className="btn k press" href={waitlistHref(state.near)}>{t("waitlist.submit")}</a>
          : onReset ? <button type="button" className="btn k press" onClick={onReset}>{t("feed.empty.reset")}</button> : null}
      </Blank>
      {state.nearby.length > 0 ? (
        <>
          <h3 className="fd-near-h">{t("find.nearby")}</h3>
          <ul className="fd-grid">{state.nearby.map((s, n) => <li key={s.store_id}><StoreCard store={s} mode={mode} className="rise" style={rise(n)} /></li>)}</ul>
        </>
      ) : null}
    </>
  );
}

export interface StoreSectionProps {
  readonly state: SearchState;
  readonly mode: ShopMode;
  readonly title: string;
  readonly onRetry: () => void;
  readonly onMore: () => void;
  readonly loadingMore: boolean;
  /** Set when a food type, a cuisine or a chip is on, so "nothing matches" can offer to drop them. */
  readonly onReset: (() => void) | null;
}

function Body({ state, mode, onRetry, onMore, loadingMore, onReset }: Omit<StoreSectionProps, "title">) {
  const t = useT();
  if (state.kind === "loading") return <div className="fd-grid" aria-hidden="true">{Array.from({ length: 8 }, (_, n) => <StoreCardSkeleton key={n} />)}</div>;
  if (state.kind === "error") {
    return <Blank title={t("shop.search.errorTitle")} body={t("shop.search.errorBody")}><button type="button" className="btn k press" onClick={onRetry}>{t("common.actions.retry")}</button></Blank>;
  }
  if (state.kind !== "ready") return null;
  if (state.results.length === 0) return <Nothing state={state} mode={mode} onReset={onReset} />;
  return (
    <>
      <ul className="fd-grid">
        {state.results.map((s, n) => <li key={s.store_id}><StoreCard store={s} mode={mode} className="rise" style={rise(n)} /></li>)}
      </ul>
      {state.cursor ? (
        <div className="fd-more">
          <button type="button" className="btn plate press" aria-busy={loadingMore} onClick={onMore}>
            {loadingMore ? <span className="wb-spin" aria-hidden="true" /> : null}{t("shop.search.more")}
          </button>
        </div>
      ) : null}
    </>
  );
}

export function StoreSection({ title, ...rest }: StoreSectionProps) {
  const t = useT();
  const { state } = rest;
  const shown = state.kind === "ready" ? state.results.length : 0;
  const count = state.kind === "loading" ? t("shop.search.loading") : shown > 0 && state.kind === "ready" ? t(state.cursor ? "shop.search.countMore" : "shop.search.count", { count: shown }) : "";
  return (
    <section className="sec" aria-labelledby={LIST_TITLE_ID} aria-busy={state.kind === "loading"}>
      <div className="sec-h">
        <h2 id={LIST_TITLE_ID} tabIndex={-1}>{title}</h2>
        {/* Always in the page, so a screen reader is told when the search starts and what it found. */}
        <span role="status" className={state.kind === "loading" ? "cx-sr" : "m fd-count"}>{count}</span>
      </div>
      <Body {...rest} />
    </section>
  );
}
