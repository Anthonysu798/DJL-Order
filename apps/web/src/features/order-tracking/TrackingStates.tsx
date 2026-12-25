// Non-loaded states of the tracking page: skeleton, the one calm "link isn't valid" state (wrong token, expired
// guest window and unknown order all look the same — no existence oracle), and a load error with retry. The receipt
// page shows the same ones. They are drawn with the customer kit, so they belong inside CustomerShell.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, LinkOffIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import "./styles/tracking.css";

/** Stays on screen for the whole visit whenever no real money moves (CHK-009). One line, so it covers little. */
export function TestOrderNotice() {
  const t = useT();
  return <p role="note" className="trk-test"><span className="dot off" aria-hidden />{t("track.testOrder")}</p>;
}

/** The page's own boxes, empty: the status card with its stops, and the bill beside it. */
export function TrackingSkeleton() {
  const t = useT();
  return (
    <div aria-busy className="trk-s">
      <p role="status" className="cx-sr">{t("track.loading")}</p>
      <div className="cols" aria-hidden>
        <div className="trk">
          <div className="oc">
            <div className="oc-top">
              <span className="sk c" style={{ width: 44, height: 44 }} />
              <div className="oc-id"><span className="sk t" style={{ width: "46%" }} /><span className="sk t" style={{ width: "30%", marginTop: 8 }} /></div>
              <span className="sk" style={{ width: 84, height: 40, borderRadius: 999 }} />
            </div>
            <div className="oc-main">
              <div className="oc-tx">
                <span className="sk" style={{ width: 132, height: 28, borderRadius: 999 }} />
                <span className="sk" style={{ width: "78%", height: 30, marginTop: 14 }} />
                <span className="sk t" style={{ width: "58%", marginTop: 12 }} />
                <span className="sk" style={{ width: 210, maxWidth: "80%", height: 56, marginTop: 14 }} />
              </div>
              <span className="sk c trk-sk-art" />
            </div>
            <div className="trk-sk-row">{[0, 1, 2, 3].map((i) => <span key={i} className="sk c" style={{ width: 36, height: 36 }} />)}</div>
          </div>
        </div>
        <div className="side">
          <span className="sk" style={{ width: 150, height: 24 }} />
          <span className="sk t" style={{ width: "84%", marginTop: 24 }} />
          <span className="sk t" style={{ width: "52%", marginTop: 10 }} />
          <span className="sk" style={{ height: 52, marginTop: 20 }} />
          <span className="sk t" style={{ width: "66%", marginTop: 16 }} />
          <span className="sk" style={{ height: 52, marginTop: 24, borderRadius: 999 }} />
        </div>
      </div>
    </div>
  );
}

/** One thing to say and one next step. It takes the focus, because it replaced what was there. */
function PlainMessage({ role, icon, title, body, action }: { readonly role: "alert" | "status"; readonly icon: IconGlyph; readonly title: string; readonly body: string; readonly action: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role={role} className="trk-msg">
      <span className="wb-ic" aria-hidden><Icon icon={icon} className="i" /></span>
      <h1>{title}</h1>
      <p>{body}</p>
      <div className="wb-act">{action}</div>
    </div>
  );
}

export function LinkInvalid() {
  const t = useT();
  return <PlainMessage role="status" icon={LinkOffIcon} title={t("track.invalid.title")} body={t("track.invalid.body")}
    action={<Link href="/account" className="btn w d press">{t("account.signIn.title")}</Link>} />;
}

export function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  const t = useT();
  return <PlainMessage role="alert" icon={AlertCircleIcon} title={t("track.error.title")} body={t("track.error.body")}
    action={<button type="button" className="btn k d press" onClick={onRetry}>{t("track.actions.retry")}</button>} />;
}
