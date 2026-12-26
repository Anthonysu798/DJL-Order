// The restaurant page while its menu is on the way: the same boxes in the same places, in the kit's moving grey.
"use client";
import { useT } from "@maple/i18n";
import "./styles/store.css";

const CARDS = [0, 1, 2, 3];

export function StoreSkeleton() {
  const t = useT();
  return (
    <main id="main" className="main st" aria-busy="true">
      <p className="cx-sr" role="status">{t("common.states.loading")}</p>
      <div className="st-cols" aria-hidden="true">
        <div className="st-menu">
          <span className="sk st-sk-cover" />
          <span className="sk c st-sk-logo" />
          <span className="sk st-sk-h" />
          <span className="sk t st-sk-l" />
          <span className="sk st-sk-facts" />
          <span className="sk st-sk-tools" />
          <div className="st-sk-tabs"><span className="sk t" /><span className="sk t" /><span className="sk t" /></div>
          <span className="sk st-sk-sec" />
          <div className="st-items">{CARDS.map((n) => <span key={n} className="sk st-sk-it" />)}</div>
        </div>
        <span className="sk st-sk-panel" />
      </div>
    </main>
  );
}
