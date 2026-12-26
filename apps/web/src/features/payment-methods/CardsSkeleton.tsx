// The page while the cards are on their way: the heading row, the lead and two card rows, in the shapes they will take.
"use client";
import { useT } from "@maple/i18n";
import "./styles/payment.css";

export function CardsSkeleton() {
  const t = useT();
  return (
    <section className="wb-sec" aria-busy="true">
      <span role="status" className="cx-sr">{t("wallet.loading")}</span>
      <div aria-hidden="true">
        <div className="wb-sh-r"><span className="sk pm-sk-h" /><span className="sk pm-sk-b" /></div>
        <span className="sk t pm-sk-l" />
        <div className="wb-card">
          {[0, 1].map((row) => (
            <div key={row} className="wb-row">
              <span className="sk pm-sk-m" />
              <span className="pm-sk-t"><span className="sk t" /><span className="sk t" /></span>
            </div>
          ))}
        </div>
        <span className="sk t pm-sk-f" />
      </div>
    </section>
  );
}
