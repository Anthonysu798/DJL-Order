// What /account/credits and /account/invite show while the server reads: grey blocks in the shape of the page, so
// nothing moves when the amounts arrive. Somebody who is signed out for certain gets the sign-in screen next, so the
// page's shape is not flashed at them first.
"use client";
import { useT } from "@maple/i18n";
import { useCustomer } from "../shop-shell/index.ts";
import "./styles/credits.css";

export function CreditsLoading() {
  const t = useT();
  const customer = useCustomer();
  if (customer === null) return <main id="main" className="main" aria-busy="true"><span role="status" className="cx-sr">{t("common.states.loading")}</span></main>;
  return (
    <main id="main" className="main" aria-busy="true">
      <div className="wb-pg cr-pg">
        <p role="status" className="cx-sr">{t("common.states.loading")}</p>
        <div className="wb-pg-h" aria-hidden="true"><span className="sk cr-sk-h" /><span className="sk t cr-sk-p" /></div>
        <div className="cr-cols" aria-hidden="true">
          <div className="cr-main"><span className="sk cr-sk-bal" /><span className="sk cr-sk-list" /></div>
          <div className="cr-side"><span className="sk cr-sk-card" /><span className="sk cr-sk-card" /></div>
        </div>
      </div>
    </main>
  );
}
