// The person's own link: to copy, or to share from a phone. The text says that the sender gets a credit too: a friend has to know that
// before they follow a recommendation.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Button, toast } from "@maple/ui";
import { useEffect, useId, useState } from "react";

export function InviteLink({ link, offer }: { readonly link: string; readonly offer: GrowthOffer }) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []); // known only in the browser
  const text = t("growth.invite.shareText", { min: formatCents(offer.min_food_cents, locale), amount: formatCents(offer.each_cents, locale) });
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${text}\n${link}`); toast({ tone: "success", title: t("growth.invite.copied") }); }
    catch { toast({ tone: "danger", title: t("growth.invite.copyFailed") }); }
  };
  const share = async () => { try { await navigator.share({ text, url: link }); } catch { /* closed without sharing */ } };
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p id={id} className="text-sm font-medium text-ink">{t("growth.invite.linkLabel")}</p>
        <p aria-labelledby={id} className="mt-1.5 rounded-sm bg-fill px-4 py-3 text-[15px] break-all text-ink select-all">{link}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" shape="key" className="min-h-12" onClick={() => void copy()}>{t("growth.invite.copy")}</Button>
        {canShare ? <Button shape="key" className="min-h-12" onClick={() => void share()}>{t("growth.invite.share")}</Button> : null}
      </div>
      <figure className="border-l-2 border-line-strong pl-4 text-[15px] text-ink-muted">
        <blockquote>{text}</blockquote>
        <figcaption className="mt-1.5 text-sm text-ink-subtle">{t("growth.invite.disclose")}</figcaption>
      </figure>
    </div>
  );
}
