// The person's own link: to copy, or to share from a phone. The text says that the sender gets a credit too: a friend has to know that
// before they follow a recommendation.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Copy01Icon, Icon, Link01Icon, Share08Icon, Tick02Icon, toast } from "@maple/ui";
import { useEffect, useId, useRef, useState } from "react";

const TICK_MS = 1600;

export function InviteLink({ link, offer }: { readonly link: string; readonly offer: GrowthOffer }) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const [canShare, setCanShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []); // known only in the browser
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const text = t("growth.invite.shareText", { min: formatCents(offer.min_food_cents, locale), amount: formatCents(offer.each_cents, locale) });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text}\n${link}`);
      toast({ tone: "success", title: t("growth.invite.copied") });
      setCopied(true); // the button shows a tick for a moment; the words come from the message above
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), TICK_MS);
    } catch { toast({ tone: "danger", title: t("growth.invite.copyFailed") }); }
  };
  const share = async () => { try { await navigator.share({ text, url: link }); } catch { /* closed without sharing */ } };
  return (
    <section className="wb-card wb-pad cr-share rise">
      <h2 id={id} className="cr-ch">{t("growth.invite.linkLabel")}</h2>
      <div className="cr-link"><Icon icon={Link01Icon} className="i" /><p aria-labelledby={id} className="cr-link-t">{link}</p></div>
      <div className="wb-act">
        <button type="button" className="btn k d press" onClick={() => void copy()}><Icon icon={copied ? Tick02Icon : Copy01Icon} className="i" />{t("growth.invite.copy")}</button>
        {canShare ? <button type="button" className="btn w d press" onClick={() => void share()}><Icon icon={Share08Icon} className="i" />{t("growth.invite.share")}</button> : null}
      </div>
      <figure className="cr-quote">
        <figcaption>{t("growth.invite.disclose")}</figcaption>
        <blockquote>{text}</blockquote>
      </figure>
    </section>
  );
}
