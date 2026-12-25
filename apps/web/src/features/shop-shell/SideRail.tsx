// The side rail of wide screens: the order on its way, where to go, language, what an order costs, whose account.
// It folds to its icons; then each link says its name in a tooltip.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon, Invoice01Icon, SidebarLeftIcon, UnfoldMoreIcon, UserIcon } from "@maple/ui";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { LanguageSeg } from "./LanguageSeg.tsx";
import { initialsOf, RAIL, type NavKey, type SitePart } from "./shellNav.ts";
import { isLive, ticketSegments, type ShellOrder } from "./shellOrders.ts";
import type { CustomerState } from "./shopCustomer.tsx";
import type { ShellFigures } from "./useShellFigures.ts";

function OrderTicket({ order }: { readonly order: ShellOrder }) {
  const t = useT();
  if (!isLive(order.stage)) return null;
  const stage = t(`frame.ticket.stage.${order.stage}`);
  return (
    <Link className="tkt" href={`/o/${order.order_id}`} aria-label={t("frame.ticket.track", { store: order.store_name, stage })}>
      <span className="tkt-top"><span className="tkt-live"><i className="dot live" />{stage}</span></span>
      <span className="tkt-sub">{order.store_name}</span>
      <span className="tkt-segs" aria-hidden="true">{ticketSegments(order.stage).map((look, i) => <i key={i} className={look || undefined} />)}</span>
      <span className="tkt-mini" aria-hidden="true"><Icon icon={Invoice01Icon} className="i" /><i className="dot live" /></span>
    </Link>
  );
}

/** Only what we charge: a flat fee per order, and nothing from the restaurant. */
function FeeReceipt() {
  const t = useT();
  return (
    <div className="chk-w">
      <div className="chk">
        <p className="chk-h">{t("frame.receipt.title")}</p>
        <div className="chk-r"><span>{t("common.money.serviceFee")}</span><i className="ld" /><span>{t("frame.receipt.feeAmount")}</span></div>
        <div className="chk-r"><span>{t("frame.receipt.commission")}</span><i className="ld" /><span>{t("frame.receipt.commissionAmount")}</span></div>
        <div className="chk-t"><span>{t("frame.receipt.total")}</span><span>{t("frame.receipt.feeAmount")}</span></div>
        <p className="chk-f">{t("frame.receipt.thanks")}</p>
      </div>
    </div>
  );
}

function AccountLink({ customer, on, mini }: { readonly customer: CustomerState; readonly on: boolean; readonly mini: boolean }) {
  const t = useT();
  if (!customer) {
    // Signed out, or not known yet: the same link, which leads to the sign-in form.
    const words = customer === null ? t("frame.account.signIn") : t("frame.account.yours");
    return (
      <Link className={on ? "acct wb-on" : "acct"} href="/account" title={mini ? words : undefined}>
        <span className="av out" aria-hidden="true"><Icon icon={UserIcon} className="i s" /></span>
        <span className="t"><b>{words}</b>{customer === null ? <span>{t("frame.account.signInNote")}</span> : null}</span>
        <Icon icon={ArrowRight01Icon} className="i s" />
      </Link>
    );
  }
  const name = customer.name ?? t("account.title");
  const initials = initialsOf(customer.name, customer.email_masked);
  return (
    <Link className={on ? "acct wb-on" : "acct"} href="/account" aria-current={on ? "page" : undefined} aria-label={t("frame.account.named", { name })} title={mini ? name : undefined}>
      <span className="av" aria-hidden="true">{initials || <Icon icon={UserIcon} className="i s" />}</span>
      <span className="t"><b>{name}</b>{customer.email_masked ? <span>{customer.email_masked}</span> : null}</span>
      <Icon icon={UnfoldMoreIcon} className="i s" />
    </Link>
  );
}

export interface SideRailProps {
  readonly part: SitePart;
  readonly customer: CustomerState;
  readonly figures: ShellFigures;
  readonly mini: boolean;
  readonly onToggle: () => void;
  /** The page is that order's own: no ticket pointing at it. */
  readonly ticket: boolean;
}

export function SideRail({ part, customer, figures, mini, onToggle, ticket }: SideRailProps) {
  const t = useT();
  const locale = useLocale();
  const first = ticket ? figures.live[0] : undefined;
  const badge = (key: NavKey): ReactNode => {
    if (key === "orders" && figures.live.length > 0) return <span className="bdg live">{t("frame.nav.active", { count: figures.live.length })}</span>;
    if (key === "credits" && figures.creditCents !== null && figures.creditCents > 0) return <span className="bdg">{formatCents(figures.creditCents, locale)}</span>;
    if (key === "addresses" && figures.addresses !== null && figures.addresses > 0) return <span className="bdg">{figures.addresses}</span>;
    return null;
  };
  return (
    <aside className={mini ? "rail mini" : "rail"}>
      <nav className="sb" aria-label={t("shop.shell.main")}>
        <div className="sb-head">
          <Link className="wm" href="/">{t("common.appName")}</Link>
          <button type="button" className="sb-tog" aria-label={t(mini ? "frame.nav.expand" : "frame.nav.collapse")} aria-expanded={!mini} onClick={onToggle}><Icon icon={SidebarLeftIcon} className="i" /></button>
        </div>
        <div className="sb-nav">
          {first ? <OrderTicket order={first} /> : null}
          {RAIL.map((group) => (
            <Fragment key={group.label}>
              <p className="rl">{t(group.label)}</p>
              {group.items.map((item) => (
                <Link key={item.key} className={part === item.key ? "nav on" : "nav"} href={item.href} aria-current={part === item.key ? "page" : undefined} title={mini ? t(item.label) : undefined}>
                  <Icon icon={item.icon} className="i" /><span className="t">{t(item.label)}</span>{badge(item.key)}
                </Link>
              ))}
            </Fragment>
          ))}
          <LanguageSeg signedIn={Boolean(customer)} />
          <div className="sb-fill" />
          <FeeReceipt />
        </div>
        <div className="sb-foot"><AccountLink customer={customer} on={part === "account"} mini={mini} /></div>
      </nav>
    </aside>
  );
}
