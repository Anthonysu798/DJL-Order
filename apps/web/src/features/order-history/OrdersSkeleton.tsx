// The list before it is there: the same header, heading and rows as the real page, as grey boxes that shimmer.
"use client";
import { useT } from "@maple/i18n";
import "./styles/orders.css";

const ROWS = [0, 1, 2, 3] as const;

function RowBones() {
  return (
    <li className="wb-orow">
      <span className="sk c wb-osk-logo" />
      <div className="wb-o-main"><span className="sk t wb-osk-a" /><span className="sk t wb-osk-b" /></div>
      <div className="wb-o-when"><span className="sk t wb-osk-b" /></div>
      <span className="sk wb-o-st wb-osk-tag" />
      <span className="sk t wb-osk-tot" />
      <span className="sk wb-osk-acts" />
    </li>
  );
}

/** A screen reader hears one line in place of the boxes. */
export function OrdersSkeleton() {
  const t = useT();
  return (
    <main id="main" className="main" aria-busy="true">
      <div className="wb-pg wb-orders">
        <p className="cx-sr" role="status">{t("history.loading")}</p>
        <div className="wb-osk" aria-hidden="true">
          <div className="wb-pg-h"><span className="sk wb-osk-h1" /><span className="sk t wb-osk-p" /></div>
          <div className="wb-osec">
            <span className="sk wb-osk-h2" />
            <div className="wb-og">
              <span className="sk wb-osk-om" />
              <ul className="wb-card wb-olist">{ROWS.map((i) => <RowBones key={i} />)}</ul>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
