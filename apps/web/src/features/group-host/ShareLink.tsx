// The link friends open: to copy, to share from a phone, and as a code for people at the same table.
"use client";
import { useT } from "@maple/i18n";
import { Copy01Icon, Icon, Share08Icon, toast } from "@maple/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { qrCode, qrPath } from "./qrCode.ts";

const QUIET = 4; // the white edge a reader needs

function Code({ link }: { readonly link: string }) {
  const t = useT();
  const rows = useMemo(() => qrCode(link), [link]);
  if (!rows) return null;
  const size = rows.length + QUIET * 2;
  return (
    <svg role="img" aria-label={t("group.host.qr")} viewBox={`${-QUIET} ${-QUIET} ${size} ${size}`} shapeRendering="crispEdges" className="gh-qr">
      <path d={qrPath(rows)} fill="#000" />
    </svg>
  );
}

export function ShareLink({ link, store }: { readonly link: string; readonly store: string }) {
  const t = useT();
  const id = useId();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []); // known only in the browser
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast({ tone: "success", title: t("group.host.copied") }); }
    catch { toast({ tone: "danger", title: t("group.host.copyFailed") }); }
  };
  const share = () => { navigator.share({ title: store, url: link }).catch(() => undefined); }; // closed without choosing: nothing to say
  return (
    <div className="gh-share">
      <Code link={link} />
      <div className="gh-share-b">
        <label htmlFor={id} className="gh-lbl">{t("group.host.link")}</label>
        <input id={id} readOnly value={link} onFocus={(e) => e.target.select()} className="gh-link" />
        <div className="wb-act">
          <button type="button" className="btn k d press" onClick={() => void copy()}><Icon icon={Copy01Icon} className="i" />{t("group.host.copy")}</button>
          {canShare ? <button type="button" className="btn w d press" onClick={share}><Icon icon={Share08Icon} className="i" />{t("group.host.share")}</button> : null}
        </div>
      </div>
    </div>
  );
}
