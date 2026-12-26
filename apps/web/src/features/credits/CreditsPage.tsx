// /account/credits: what the person has, their stamp card, where each credit came from, and the rules in plain words. Every
// amount is the server's.
"use client";
import type { MyCredits } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import {
  Alert02Icon, ArrowTurnBackwardIcon, Award01Icon, Cancel01Icon, Coupon01Icon, HourglassIcon, Icon, InformationCircleIcon, ShoppingBag01Icon, Tick02Icon,
  Ticket01Icon, UserGroupIcon, UserIcon, type IconGlyph,
} from "@maple/ui";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CreditFrame, CreditNote } from "./CreditFrame.tsx";

type Line = MyCredits["lines"][number];
const LINE_ICON: Readonly<Record<Line["kind"], IconGlyph>> = {
  INVITED: UserGroupIcon, WAS_INVITED: UserIcon, REWARD: Award01Icon, GIVEN: Coupon01Icon, USED: ShoppingBag01Icon, HELD: HourglassIcon, RETURNED: ArrowTurnBackwardIcon, ENDED: Cancel01Icon,
};
const step = (i: number) => ({ "--i": i }) as CSSProperties;

function Balance({ c }: { readonly c: MyCredits }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <section className="cr-bal rise" style={step(1)} aria-label={t("credit.title")}>
      <p className="cr-bal-k"><Icon icon={Ticket01Icon} className="i s" />{t("credit.title")}</p>
      <p className="cr-bal-l">{t("growth.credits.available")}</p>
      <p className="cr-bal-n">{money(c.available_cents)}</p>
      {c.held_cents > 0 || c.to_cover_cents > 0 ? (
        <div className="cr-bal-notes">
          {c.held_cents > 0 ? <p><Icon icon={HourglassIcon} className="i s" /><span>{t("growth.credits.held", { amount: money(c.held_cents) })}</span></p> : null}
          {c.to_cover_cents > 0 ? <p><Icon icon={InformationCircleIcon} className="i s" /><span>{t("growth.credits.cover", { amount: money(c.to_cover_cents) })}</span></p> : null}
        </div>
      ) : null}
      <div className="cr-bal-a"><Link href="/account/invite" className="btn w press"><Icon icon={UserGroupIcon} className="i" />{t("growth.credits.panelInvite")}</Link></div>
    </section>
  );
}

function Stamps({ c }: { readonly c: MyCredits }) {
  const t = useT();
  const locale = useLocale();
  const s = c.stamps;
  const have = Math.min(s.counted, s.needed);
  return (
    <section className="wb-card wb-pad cr-stamps rise" style={step(2)}>
      <h2 className="cr-ch">{t("growth.credits.stampsTitle")}</h2>
      <p className="cr-sl">{t("growth.credits.stampsLead", { min: formatCents(s.min_food_cents, locale), needed: s.needed, reward: formatCents(s.reward_cents, locale) })}</p>
      <div aria-hidden="true" className="cr-dots">
        {Array.from({ length: s.needed }, (_, i) => <span key={i} className={i < have ? "cr-dot on" : "cr-dot"} style={step(i)}>{i < have ? <Icon icon={Tick02Icon} className="i s" /> : null}</span>)}
      </div>
      <p className="cr-count">{t("growth.credits.stampsCount", { have, needed: s.needed })}</p>
      {s.waiting > 0 ? <p className="cr-sl">{t("growth.credits.stampsWaiting", { count: s.waiting })}</p> : null}
      {c.waiting_rewards_cents > 0 ? <p className="cr-sl">{t("growth.credits.rewardWaits", { amount: formatCents(c.waiting_rewards_cents, locale) })}</p> : null}
    </section>
  );
}

function History({ lines }: { readonly lines: MyCredits["lines"] }) {
  const t = useT();
  const locale = useLocale();
  return (
    <section className="rise" style={step(3)}>
      <div className="cr-sh"><h2 className="cr-h">{t("growth.credits.historyTitle")}</h2></div>
      {lines.length === 0 ? (
        <div className="wb-card wb-empty"><span className="wb-ic" aria-hidden="true"><Icon icon={Ticket01Icon} className="i" /></span><p>{t("growth.credits.none")}</p></div>
      ) : (
        <ul className="wb-card cr-list">
          {lines.map((l, i) => (
            <li key={`${i}-${l.at}`} className="wb-row">
              <span className="wb-ic" aria-hidden="true"><Icon icon={LINE_ICON[l.kind]} className="i" /></span>
              <span className="wb-tx"><b>{t(`growth.credits.line.${l.kind}`)}</b><span>{formatDay(l.at, locale, FALLBACK_TIME_ZONE)}</span></span>
              <span className={l.cents > 0 ? "cr-amt up" : "cr-amt"}>{formatCents(l.cents, locale, { signed: true })}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CreditsPage({ c }: { readonly c: MyCredits }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <CreditFrame title={t("growth.credits.title")} lead={t("growth.credits.lead")}>
      {c.earning_stopped ? (
        <CreditNote icon={Alert02Icon} warn className="cr-top" action={<Link href="/help" className="btn w press wb-sm">{t("growth.credits.help")}</Link>}>{t("growth.credits.stopped")}</CreditNote>
      ) : null}
      <div className="cr-cols">
        <div className="cr-main">
          <Balance c={c} />
          <History lines={c.lines} />
        </div>
        <div className="cr-side">
          {c.stamps.reward_cents > 0 ? <Stamps c={c} /> : null}
          <section className="wb-card wb-pad rise" style={step(4)}>
            <h2 className="cr-ch">{t("growth.credits.howTitle")}</h2>
            <ul className="cr-rules">
              {[t("growth.credits.how1", { min: money(c.offer.use_min_food_cents), max: money(c.offer.use_max_cents) }), t("growth.credits.how2"), t("growth.credits.how3")].map((rule) => (
                <li key={rule}><Icon icon={Tick02Icon} className="i s" /><span>{rule}</span></li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </CreditFrame>
  );
}
