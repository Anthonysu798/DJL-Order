// /account/invite: the person's link, how far each friend has come, and the invitation they used themselves.
"use client";
import type { InviteStep, MyInvite } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { buttonVariants, Notice, Section, StatusChip, type Tone } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { TitlePage } from "../plain-page/index.ts";
import { ConfirmPhone } from "./ConfirmPhone.tsx";
import { InviteLink } from "./InviteLink.tsx";
import { InviteRules } from "./InviteRules.tsx";

/** The server sends days, not moments. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const PART = "border-t border-line pt-8 mt-8";
const TONE: Readonly<Record<InviteStep, Tone>> = { JOINED: "neutral", ORDERED: "info", CHECKING: "info", NEXT_MONTH: "info", PAID: "success", NOT_COUNTED: "danger" };

function Used({ invite, onChange }: { readonly invite: MyInvite; readonly onChange: (i: MyInvite) => void }) {
  const t = useT();
  const locale = useLocale();
  const u = invite.used;
  if (!u) return null;
  if (u.step === "JOINED" && !u.phone_confirmed) return <ConfirmPhone onDone={onChange} />;
  return (
    <Section title={t("growth.invite.usedTitle")} actions={<StatusChip tone={TONE[u.step]}>{t(`growth.invite.step.${u.step}`)}</StatusChip>}>
      {u.step === "JOINED" ? (
        <>
          <p className="text-[15px] text-ink-muted">{t("growth.invite.usedReady", { min: formatCents(invite.offer.min_food_cents, locale), amount: formatCents(invite.offer.each_cents, locale) })}</p>
          <Link href="/search" className={buttonVariants({ variant: "primary", shape: "key", className: "mt-4 min-h-12" })}>{t("growth.invite.find")}</Link>
        </>
      ) : null}
      {u.pays_after ? <p className="text-[15px] text-ink-muted">{t("growth.invite.paysAfter", { date: formatDay(noon(u.pays_after), locale, "UTC") })}</p> : null}
    </Section>
  );
}

export function InvitePage({ first }: { readonly first: MyInvite }) {
  const t = useT();
  const locale = useLocale();
  const [invite, setInvite] = useState(first);
  const { offer, friends, link } = invite;
  const money = (cents: number) => formatCents(cents, locale);
  const day = (at: string) => formatDay(noon(at), locale, "UTC");
  const unusable = invite.earning_stopped ? "growth.credits.stopped" : offer.invitations === "PAUSED" ? "growth.invite.paused" : link ? null : "growth.invite.noLink";
  return (
    <TitlePage title={t("growth.invite.title")} lead={t("growth.invite.lead", { min: money(offer.min_food_cents), amount: money(offer.each_cents) })}
      aside={<Link href="/account/credits" className={buttonVariants({ variant: "secondary", shape: "key" })}>{t("growth.credits.panelOpen")}</Link>}>
      {invite.used ? <div className="mb-8 border-b border-line pb-8"><Used invite={invite} onChange={setInvite} /></div> : null}
      {unusable ? <Notice>{t(unusable)}</Notice> : link ? <InviteLink link={link} offer={offer} /> : null}
      <div className={PART}>
        <Section title={t("growth.invite.friendsTitle")} description={t("growth.invite.friendsNote")}>
          {friends.length === 0 ? <p className="text-[15px] text-ink-muted">{t("growth.invite.friendsNone")}</p> : (
            <ul className="divide-y divide-line border-y border-line">
              {friends.map((f, i) => (
                <li key={`${f.joined_on}-${i}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px] text-ink">{t("growth.invite.joined", { date: day(f.joined_on) })}</p>
                    {f.pays_after ? <p className="text-sm text-ink-subtle">{t("growth.invite.paysAfter", { date: day(f.pays_after) })}</p> : null}
                  </div>
                  <StatusChip tone={TONE[f.step]}>{t(`growth.invite.step.${f.step}`)}</StatusChip>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <div className={PART}><InviteRules offer={offer} /></div>
    </TitlePage>
  );
}
