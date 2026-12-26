// The page before the order is known, and the conversation before the thread is: grey shapes where the header, the
// turns, the message box and the side cards will be, with the kit's shimmer.
"use client";
import { useT } from "@maple/i18n";

/** A report on the right, an answer on the left: what the thread will look like. */
export function ThreadSkeleton() {
  return (
    <div className="hc-sks" aria-hidden="true">
      <span className="sk hc-sk-day" />
      <span className="sk hc-sk-me" />
      <span className="sk hc-sk-fold" />
      <span className="hc-sk-them"><span className="sk hc-sk-av" /><span className="sk hc-sk-tx" /></span>
      <span className="sk hc-sk-me short" />
    </div>
  );
}

export function HelpSkeleton() {
  const t = useT();
  return (
    <main id="main" className="main hc" data-fill aria-busy="true">
      <p role="status" className="cx-sr">{t("track.loading")}</p>
      <div className="hc-chat" aria-hidden="true">
        <div className="hc-hd"><span className="sk hc-sk-mark" /><div className="hc-ti"><span className="sk hc-sk-h" /><span className="sk t hc-sk-p" /></div></div>
        <div className="hc-th"><div className="hc-in"><ThreadSkeleton /></div></div>
        <div className="hc-cw"><div className="hc-cw-in"><span className="sk hc-sk-cmp" /></div></div>
      </div>
      <div className="hc-side" aria-hidden="true">
        <div><span className="sk t hc-sk-h2" /><span className="sk hc-sk-card" /></div>
        <div><span className="sk t hc-sk-h2" /><span className="sk hc-sk-card low" /></div>
        <div><span className="sk t hc-sk-h2" /><span className="sk t hc-sk-line" /><span className="sk t hc-sk-line" /></div>
      </div>
    </main>
  );
}
