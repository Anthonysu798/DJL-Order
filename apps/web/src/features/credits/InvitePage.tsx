// /account/invite: the person's link, how far each friend has come, and the invitation they used themselves.
"use client";
import type { InviteStep, MyInvite } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Icon, InformationCircleIcon, OfflineIcon, Tick02Icon, UserGroupIcon, UserIcon } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { useOnline } from "../connectivity/index.ts";
import { ConfirmPhone } from "./ConfirmPhone.tsx";
import { CreditFrame, CreditNote } from "./CreditFrame.tsx";
import { InviteLink } from "./InviteLink.tsx";
import { InviteRules } from "./InviteRules.tsx";

/** The server sends days, not moments. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** Green once the credit is there, red where it never will be, grey on the way. */
const TAG: Readonly<Record<InviteStep, string>> = { JOINED: "wb-tag g", ORDERED: "wb-tag g", CHECKING: "wb-tag g", NEXT_MONTH: "wb-tag g", PAID: "wb-tag", NOT_COUNTED: "wb-tag r" };

function StepTag({ step }: { readonly step: InviteStep }) {
  const t = useT();
  return <span className={TAG[step]}>{step === "PAID" ? <Icon icon={Tick02Icon} className="i" /> : null}{t(`growth.invite.step.${step}`)}</span>;
}

function Used({ invite, onChange }: { readonly invite: MyInvite; readonly onChange: (i: MyInvite) => void }) {
  const t = useT();
  const locale = useLocale();
  const u = invite.used;
  if (!u) return null;
  if (u.step === "JOINED" && !u.phone_confirmed) return <ConfirmPhone onDone={onChange} />;
  return (
    <section className="wb-card wb-pad rise">
      <div className="cr-card-h"><h2 className="cr-ch">{t("growth.invite.usedTitle")}</h2><StepTag step={u.step} /></div>
      {u.step === "JOINED" ? (
        <>
          <p className="cr-sl">{t("growth.invite.usedReady", { min: formatCents(invite.offer.min_food_cents, locale), amount: formatCents(invite.offer.each_cents, locale) })}</p>
          <div className="wb-act"><Link href="/search" className="btn k d press">{t("growth.invite.find")}</Link></div>
        </>
      ) : null}
      {u.pays_after ? <p className="cr-sl">{t("growth.invite.paysAfter", { date: formatDay(noon(u.pays_after), locale, "UTC") })}</p> : null}
    </section>
  );
}

function Friends({ friends }: { readonly friends: MyInvite["friends"] }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string) => formatDay(noon(at), locale, "UTC");
  return (
    <section className="rise">
      <div className="cr-sh"><h2 className="cr-h">{t("growth.invite.friendsTitle")}</h2><p className="m">{t("growth.invite.friendsNote")}</p></div>
      {friends.length === 0 ? (
        <div className="wb-card wb-empty"><span className="wb-ic" aria-hidden="true"><Icon icon={UserGroupIcon} className="i" /></span><p>{t("growth.invite.friendsNone")}</p></div>
      ) : (
        <ul className="wb-card cr-list">
          {friends.map((f, i) => (
            <li key={`${f.joined_on}-${i}`} className="wb-row">
              <span className="wb-ic" aria-hidden="true"><Icon icon={UserIcon} className="i" /></span>
              <span className="wb-tx"><b>{t("growth.invite.joined", { date: day(f.joined_on) })}</b>{f.pays_after ? <span>{t("growth.invite.paysAfter", { date: day(f.pays_after) })}</span> : null}</span>
              <StepTag step={f.step} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function InvitePage({ first }: { readonly first: MyInvite }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const [invite, setInvite] = useState(first);
  const { offer, friends, link } = invite;
  const money = (cents: number) => formatCents(cents, locale);
  const unusable = invite.earning_stopped ? "growth.credits.stopped" : offer.invitations === "PAUSED" ? "growth.invite.paused" : link ? null : "growth.invite.noLink";
  return (
    <CreditFrame title={t("growth.invite.title")} lead={t("growth.invite.lead", { min: money(offer.min_food_cents), amount: money(offer.each_cents) })} back={{ href: "/account/credits", label: t("growth.credits.panelOpen") }}>
      {!online ? <CreditNote icon={OfflineIcon} className="cr-top">{t("common.states.offline")}</CreditNote> : null}
      <div className="cr-cols">
        <div className="cr-main">
          {invite.used ? <Used invite={invite} onChange={setInvite} /> : null}
          {unusable ? <CreditNote icon={InformationCircleIcon}>{t(unusable)}</CreditNote> : link ? <InviteLink link={link} offer={offer} /> : null}
          <Friends friends={friends} />
        </div>
        <div className="cr-side"><InviteRules offer={offer} /></div>
      </div>
    </CreditFrame>
  );
}
