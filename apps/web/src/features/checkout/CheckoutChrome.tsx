// Page chrome for the public checkout, as the approved board draws it: the slim bar (help, "Secure checkout", language),
// the persistent test-mode line (CHK-009), the title, and the language again at the foot of a phone.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ArrowLeft02Icon, HelpCircleIcon, Icon, SquareLock02Icon } from "@maple/ui";
import Link from "next/link";
import { LanguagePicker } from "../language-picker/index.ts";

/** Where "back" goes: the restaurant's menu, for an order started on this site. An order from a chat has no page behind it. */
export function storeBack(review: CheckoutReview): string | null {
  return review.channel === "WEB" ? `/s/${encodeURIComponent(review.store.slug)}` : null;
}

function TestModeBanner() {
  const t = useT();
  return (
    <div className="co-testline">
      <p role="note">
        <span className="co-testdot" aria-hidden="true" />
        <b>{t("checkout.testBanner")}</b>
        <span className="more">{t("checkout.testBannerBody")}</span>
      </p>
    </div>
  );
}

interface TopProps {
  /** No real money moves: the line that says so stays on screen with the bar. */
  readonly test: boolean;
  readonly back: { readonly href: string; readonly label: string } | null;
}

export function CheckoutTop({ test, back }: TopProps) {
  const t = useT();
  return (
    <header className="co-top">
      {test ? <TestModeBanner /> : null}
      <div className="cbar-in">
        {back ? <Link className="rnd press co-back" href={back.href} aria-label={back.label}><Icon icon={ArrowLeft02Icon} className="i" /></Link> : null}
        <Link className="wm" href="/">{t("common.appName")}</Link>
        <span className="co-grow" />
        {/* Beside the page, like the legal texts: nothing typed here is lost. */}
        <a href="/help" target="_blank" rel="noopener noreferrer" className="chelp press">
          <Icon icon={HelpCircleIcon} className="i" /><span>{t("pay.help")}</span><span className="cx-sr"> ({t("checkout.pay.newTab")})</span>
        </a>
        <span className="secure"><Icon icon={SquareLock02Icon} className="i s" /><span>{t("checkout.secure")}</span></span>
        {/* Its own box: the picker's utility classes would win over the rule that hides it on a phone (it is at the foot there). */}
        <div className="co-lang"><LanguagePicker /></div>
      </div>
    </header>
  );
}

/** The bar has no room for the language on a phone, so it stands at the end of the page there. */
export function CheckoutFoot() {
  return <div className="co-foot"><LanguagePicker /></div>;
}

const ASSISTANTS = new Set(["CHATGPT", "CLAUDE", "OTHER_MCP"]);

/** The top of the steps. The big word is "Checkout"; the page's one h1 stays the restaurant's name, which is what a
 *  screen reader (and anything else that asks what this page is about) should hear first. */
export function CheckoutLead({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const back = storeBack(review);
  const channel = review.channel === "CHATGPT" || review.channel === "CLAUDE" ? review.channel : "other";
  return (
    <>
      {back ? <Link href={back} className="back-l"><Icon icon={ArrowLeft02Icon} className="i s" />{t("pay.back", { store: review.store.name })}</Link> : null}
      <p className="co-h1" aria-hidden="true">{t("pay.title")}</p>
      <h1 className="cx-sr">{review.store.name}</h1>
      {ASSISTANTS.has(review.channel) ? <p className="m co-from">{t(`checkout.fromChannel.${channel}`)}</p> : null}
    </>
  );
}
