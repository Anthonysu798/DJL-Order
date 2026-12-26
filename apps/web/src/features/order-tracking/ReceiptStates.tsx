// What the receipt page shows while there is no receipt: a skeleton in the card's own shape, one calm "not available"
// state (a wrong link, an expired guest window and an unknown order all look the same: no existence oracle), and a
// load error with a retry. The two messages take the focus, because they replaced what was there.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, Invoice01Icon, OfflineIcon, RefreshIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

const wide = (percent: number): CSSProperties => ({ width: `${percent}%` });

function SkRow({ left, right }: { readonly left: number; readonly right: number }) {
  return <div className="rcp-sk-r"><span className="sk t" style={wide(left)} /><span className="sk t" style={wide(right)} /></div>;
}

function SkLine({ name, note }: { readonly name: number; readonly note: number }) {
  return (
    <div className="rcp-sk-r ln">
      <span className="sk rcp-sk-q" />
      <span className="rcp-sk-grow"><span className="sk t" style={wide(name)} /><span className="sk t" style={wide(note)} /></span>
      <span className="sk t" style={wide(14)} />
    </div>
  );
}

export function ReceiptSkeleton() {
  const t = useT();
  return (
    <div className="rcp-cols" aria-busy="true">
      <p role="status" className="cx-sr">{t("receipt.loading")}</p>
      <div className="rcp-card" aria-hidden="true">
        <div className="rcp rcp-sk">
          <div className="rcp-hd"><span className="sk c rcp-sk-logo" /><span className="rcp-sk-grow"><span className="sk t" style={wide(58)} /><span className="sk t" style={wide(24)} /></span></div>
          <div className="rcp-facts"><SkRow left={30} right={22} /><SkRow left={18} right={40} /><SkRow left={26} right={18} /></div>
          <div className="rcp-lns"><SkLine name={52} note={34} /><SkLine name={40} note={58} /><SkLine name={46} note={28} /></div>
          <SkRow left={22} right={16} /><SkRow left={28} right={14} /><SkRow left={20} right={14} />
          <div className="bill-t"><span className="sk t" style={wide(16)} /><span className="sk rcp-sk-tot" style={wide(30)} /></div>
          <div className="rcp-sk-r"><span className="sk t" style={wide(46)} /></div>
        </div>
      </div>
      <div className="rcp-side" aria-hidden="true"><span className="sk rcp-sk-btn" /></div>
    </div>
  );
}

function Message({ role, icon, title, body, children }: { readonly role: "alert" | "status"; readonly icon: IconGlyph; readonly title: string; readonly body: string; readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role={role} className="rcp-msg rise">
      <span className="wb-ic" aria-hidden="true"><Icon icon={icon} className="i" /></span>
      <h1>{title}</h1>
      <p>{body}</p>
      <div className="wb-act">{children}</div>
    </div>
  );
}

/** The same words as the order page's own state for a link that no longer opens anything. */
export function ReceiptUnavailable() {
  const t = useT();
  return (
    <Message role="status" icon={Invoice01Icon} title={t("track.invalid.title")} body={t("track.invalid.body")}>
      <Link href="/account" className="btn w press">{t("account.signIn.title")}</Link>
    </Message>
  );
}

/** `offline`: the browser says there is no connection, so the body says that instead; the page asks again by itself once it is back. */
export function ReceiptError({ onRetry, offline }: { readonly onRetry: () => void; readonly offline: boolean }) {
  const t = useT();
  return (
    <Message role="alert" icon={offline ? OfflineIcon : AlertCircleIcon} title={t("receipt.error.title")} body={offline ? t("receipt.offline") : t("receipt.error.body")}>
      <button type="button" className="btn k press" onClick={onRetry}><Icon icon={RefreshIcon} className="i" />{t("track.actions.retry")}</button>
    </Message>
  );
}
