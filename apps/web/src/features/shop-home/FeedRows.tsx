// The two rows above the grid, both made only from the restaurants the search returned: the ones whose own pickup time
// is short, and the cuisines those restaurants carry. A cuisine tile searches for that cuisine; it shows no count,
// because the search gives none. The design's "Delivered soonest" row is left out: a page of results cannot say which
// restaurant is soonest of all.
"use client";
import type { SearchResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ArrowLeft01Icon, ArrowRight01Icon, Icon, Restaurant01Icon } from "@maple/ui";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { cuisineImage, cuisineName, StoreCard, StoreCardSkeleton } from "../shop-search/index.ts";
import type { ShopMode } from "../shop-shell/index.ts";
import { QUICK_MINUTES } from "./feedModel.ts";
import { scrollRow } from "./scrollRow.ts";

const ROW_STEP = 680;

export function QuickRow({ stores, mode }: { readonly stores: readonly SearchResult[]; readonly mode: ShopMode }) {
  const t = useT();
  const row = useRef<HTMLUListElement>(null);
  return (
    <section className="sec rise" style={{ "--i": 4 } as CSSProperties} aria-labelledby="fd-quick-title">
      <div className="sec-h">
        <h2 id="fd-quick-title">{t("feed.quick.title", { minutes: QUICK_MINUTES })}</h2>
        <button type="button" className="rnd plate press" aria-label={t("feed.row.previous")} onClick={() => scrollRow(row.current, -ROW_STEP)}><Icon icon={ArrowLeft01Icon} className="i" /></button>
        <button type="button" className="rnd plate press" aria-label={t("feed.row.next")} onClick={() => scrollRow(row.current, ROW_STEP)}><Icon icon={ArrowRight01Icon} className="i" /></button>
      </div>
      <ul className="fd-row" ref={row}>
        {stores.map((s) => <li key={s.store_id} className="fd-row-card"><StoreCard store={s} mode={mode} /></li>)}
      </ul>
    </section>
  );
}

export function CuisineRow({ tags, onPick }: { readonly tags: readonly string[]; readonly onPick: (tag: string) => void }) {
  const t = useT();
  return (
    <section className="sec rise" style={{ "--i": 5 } as CSSProperties} aria-labelledby="fd-cuisines-title">
      <div className="sec-h"><h2 id="fd-cuisines-title">{t("feed.cuisines.title")}</h2></div>
      <ul className="fd-row">
        {tags.map((tag) => {
          const picture = cuisineImage([tag]);
          return (
            <li key={tag}>
              <button type="button" className="fd-cui press" onClick={() => onPick(tag)}>
                <span className="rc-ph">{picture ? <Image src={picture} alt="" width={104} height={104} draggable={false} /> : <Icon icon={Restaurant01Icon} size={40} />}</span>
                <b>{cuisineName(t, tag)}</b>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The shape of a row of cards while the search is on its way. */
export function RowSkeleton() {
  return (
    <div className="sec" aria-hidden="true">
      <span className="sk fd-sk-h" />
      <div className="fd-row">{[0, 1, 2, 3].map((n) => <div key={n} className="fd-row-card"><StoreCardSkeleton /></div>)}</div>
    </div>
  );
}
