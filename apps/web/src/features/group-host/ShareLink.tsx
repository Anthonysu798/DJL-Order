// The link friends open: to copy, to share from a phone, and as a code for people at the same table.
"use client";
import { useT } from "@maple/i18n";
import { Button, toast } from "@maple/ui";
import { useEffect, useId, useMemo, useState } from "react";
import { qrCode, qrPath } from "./qrCode.ts";

const QUIET = 4; // the white edge a reader needs

function Code({ link }: { readonly link: string }) {
  const t = useT();
  const rows = useMemo(() => qrCode(link), [link]);
  if (!rows) return null;
  const size = rows.length + QUIET * 2;
  return (
    <svg role="img" aria-label={t("group.host.qr")} viewBox={`${-QUIET} ${-QUIET} ${size} ${size}`} shapeRendering="crispEdges" className="size-40 shrink-0 rounded-sm border border-line bg-white">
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
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <Code link={link} />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium text-ink">{t("group.host.link")}</label>
          <input id={id} readOnly value={link} onFocus={(e) => e.target.select()} className="min-h-12 w-full rounded-sm border border-field bg-surface px-3.5 text-[15px] text-ellipsis text-ink" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button shape="key" className="min-h-11" onClick={() => void copy()}>{t("group.host.copy")}</Button>
          {canShare ? <Button shape="key" className="min-h-11" onClick={share}>{t("group.host.share")}</Button> : null}
        </div>
      </div>
    </div>
  );
}
