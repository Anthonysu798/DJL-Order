// "What you pay" on /chat: the five lines of a bill and when the card is charged, then the two ways on from here (order
// on this site; add a restaurant). The sentences are the ones the home page had (shop.home.*).
import type { MessageKey, MessageVars } from "@maple/i18n";
import { FeesIcon, CreditCardIcon, Icon, Invoice01Icon, ReceiptDollarIcon, Scooter01Icon, Search01Icon, SpoonAndForkIcon, Store01Icon } from "@maple/ui";
import Link from "next/link";

type T = (key: MessageKey, values?: MessageVars) => string;

const ROWS = [["food", SpoonAndForkIcon], ["fee", ReceiptDollarIcon], ["tax", Invoice01Icon], ["delivery", Scooter01Icon], ["tip", FeesIcon]] as const;

export function MoneyRows({ t }: { readonly t: T }) {
  return (
    <section className="sec rise" style={{ animationDelay: "140ms" }} aria-labelledby="co-money">
      <div className="co-h">
        <h2 id="co-money">{t("shop.home.moneyTitle")}</h2>
        <p>{t("shop.home.title")}</p>
      </div>
      <dl className="wb-card co-money">
        {ROWS.map(([k, icon]) => (
          <div key={k} className="wb-row">
            <dt><span className="wb-ic"><Icon icon={icon} className="i" /></span>{t(`shop.home.money.${k}`)}</dt>
            <dd>{t(`shop.home.money.${k}Note`)}</dd>
          </div>
        ))}
      </dl>
      <div className="wb-card co-charge">
        <div className="wb-row">
          <span className="wb-ic"><Icon icon={CreditCardIcon} className="i" /></span>
          <div className="wb-tx"><h3>{t("shop.home.chargeTitle")}</h3><p>{t("shop.home.chargeBody")}</p></div>
        </div>
      </div>
    </section>
  );
}

/** `base`: "" or the language this address starts with ("/fr"). Signing a restaurant up is another part of the site, so
 * that link is a full page load. */
export function NextSteps({ t, base }: { readonly t: T; readonly base: string }) {
  return (
    <div className="sec wb-card co-next rise" style={{ animationDelay: "210ms" }}>
      <div className="wb-row">
        <span className="wb-ic"><Icon icon={Search01Icon} className="i" /></span>
        <div className="wb-tx"><b>{t("shop.home.metaTitle")}</b><span>{t("shop.home.lead")}</span></div>
        <div className="wb-acts"><Link className="btn w d press wb-sm" href={base || "/"}>{t("shop.cart.browse")}</Link></div>
      </div>
      <div className="wb-row">
        <span className="wb-ic"><Icon icon={Store01Icon} className="i" /></span>
        <div className="wb-tx"><b>{t("shop.home.restaurantsTitle")}</b><span>{t("shop.home.restaurantsBody")}</span></div>
        <div className="wb-acts"><a className="btn w d press wb-sm" href="/sign-in?mode=signup">{t("shop.home.restaurantsAction")}</a></div>
      </div>
    </div>
  );
}
