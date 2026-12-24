// /account/credits: what the person has, their stamp card, where each credit came from, and the rules in plain words. Every
// amount is the server's.
"use client";
import type { MyCredits } from "@maple/contracts";
import { FALLBACK_TIME_ZONE, formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { AmountRow, buttonVariants, Notice, Section } from "@maple/ui";
import Link from "next/link";
import { TitlePage } from "../plain-page/index.ts";

const PART = "border-t border-line pt-8 mt-8";

function Stamps({ c }: { readonly c: MyCredits }) {
  const t = useT();
  const locale = useLocale();
  const s = c.stamps;
  const have = Math.min(s.counted, s.needed);
  return (
    <Section title={t("growth.credits.stampsTitle")} description={t("growth.credits.stampsLead", { min: formatCents(s.min_food_cents, locale), needed: s.needed, reward: formatCents(s.reward_cents, locale) })}>
      <div aria-hidden className="flex flex-wrap gap-2">
        {Array.from({ length: s.needed }, (_, i) => <span key={i} className={i < have ? "size-7 rounded-full bg-ink" : "size-7 rounded-full border border-field"} />)}
      </div>
      <p className="m-tnum mt-3 text-[15px] text-ink">{t("growth.credits.stampsCount", { have, needed: s.needed })}</p>
      {s.waiting > 0 ? <p className="mt-1 text-sm text-ink-muted">{t("growth.credits.stampsWaiting", { count: s.waiting })}</p> : null}
      {c.waiting_rewards_cents > 0 ? <p className="mt-1 text-sm text-ink-muted">{t("growth.credits.rewardWaits", { amount: formatCents(c.waiting_rewards_cents, locale) })}</p> : null}
    </Section>
  );
}

export function CreditsPage({ c }: { readonly c: MyCredits }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <TitlePage title={t("growth.credits.title")} lead={t("growth.credits.lead")}
      aside={<Link href="/account/invite" className={buttonVariants({ variant: "secondary", shape: "key" })}>{t("growth.credits.panelInvite")}</Link>}>
      {c.earning_stopped ? (
        <Notice tone="warning" className="mb-8" action={<Link href="/help" className={buttonVariants({ variant: "secondary", size: "sm", shape: "key", className: "min-h-11" })}>{t("growth.credits.help")}</Link>}>
          {t("growth.credits.stopped")}
        </Notice>
      ) : null}
      <p className="text-[15px] text-ink-muted">{t("growth.credits.available")}</p>
      <p className="m-tnum mt-1 text-[40px] leading-none font-bold text-ink">{money(c.available_cents)}</p>
      {c.held_cents > 0 ? <p className="mt-3 text-[15px] text-ink-muted">{t("growth.credits.held", { amount: money(c.held_cents) })}</p> : null}
      {c.to_cover_cents > 0 ? <p className="mt-3 text-[15px] text-ink-muted">{t("growth.credits.cover", { amount: money(c.to_cover_cents) })}</p> : null}
      {c.stamps.reward_cents > 0 ? <div className={PART}><Stamps c={c} /></div> : null}
      <div className={PART}>
        <Section title={t("growth.credits.historyTitle")}>
          {c.lines.length === 0 ? <p className="text-[15px] text-ink-muted">{t("growth.credits.none")}</p> : (
            <dl className="divide-y divide-line">
              {c.lines.map((l) => (
                <AmountRow key={`${l.at}-${l.kind}-${l.cents}`} className="py-3" label={t(`growth.credits.line.${l.kind}`)} note={formatDay(l.at, locale, FALLBACK_TIME_ZONE)} value={formatCents(l.cents, locale, { signed: true })} />
              ))}
            </dl>
          )}
        </Section>
      </div>
      <div className={PART}>
        <Section title={t("growth.credits.howTitle")}>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] text-ink-muted">
            <li>{t("growth.credits.how1", { min: money(c.offer.use_min_food_cents), max: money(c.offer.use_max_cents) })}</li>
            <li>{t("growth.credits.how2")}</li>
            <li>{t("growth.credits.how3")}</li>
          </ul>
        </Section>
      </div>
    </TitlePage>
  );
}
