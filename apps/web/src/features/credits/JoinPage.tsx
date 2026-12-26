// /invite/{code}: what a friend sees. Before sign-in only the offer and its rules; the code is checked once they are signed in, so a
// stranger can't learn whose link it is.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT, type MessageKey } from "@maple/i18n";
import { Alert02Icon, AlertCircleIcon, Icon, InformationCircleIcon, OfflineIcon, Ticket01Icon } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiCall } from "../api/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { CreditFrame, CreditNote } from "./CreditFrame.tsx";
import { InviteRules } from "./InviteRules.tsx";
import { joinProblem } from "./inviteProblem.ts";

interface Props { readonly code: string; readonly offer: GrowthOffer; readonly signedIn: boolean }

function Accept({ code }: { readonly code: string }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const accept = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const { joined } = await apiCall<{ joined: boolean }>("POST", "/v1/me/invite/join", { code });
      if (joined) return router.push("/account/invite");
      setProblem("growth.join.already");
    } catch (e) { setProblem(joinProblem(e)); }
    setBusy(false);
  };
  const already = problem === "growth.join.already";
  if (problem && (already || problem === "growth.join.cannotUse" || problem === "growth.join.paused")) { // nothing to try again
    return (
      <CreditNote icon={Alert02Icon} alert className="cr-go" action={<Link href={already ? "/account/invite" : "/search"} className="btn w press wb-sm">{t(already ? "growth.join.seeInvite" : "growth.invite.find")}</Link>}>
        {t(problem)}
      </CreditNote>
    );
  }
  return (
    <div className="cr-go">
      <button type="button" className="btn w lg press" disabled={busy} aria-busy={busy} onClick={() => void accept()}>{busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("growth.join.accept")}</button>
      {problem ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(problem)}</span></p> : null}
    </div>
  );
}

export function JoinPage({ code, offer, signedIn }: Props) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const open = offer.invitations === "OPEN";
  return (
    <CreditFrame title={t("growth.join.title")} lead={t("growth.join.lead", { min: formatCents(offer.min_food_cents, locale), amount: formatCents(offer.each_cents, locale) })}>
      {!online ? <CreditNote icon={OfflineIcon} className="cr-top">{t("common.states.offline")}</CreditNote> : null}
      <div className="cr-cols">
        <div className="cr-main">
          <section className="cr-bal rise" aria-label={t("credit.title")}>
            <p className="cr-bal-k"><Icon icon={Ticket01Icon} className="i s" />{t("credit.title")}</p>
            <p className="cr-bal-n">{formatCents(offer.each_cents, locale)}</p>
            <div className="cr-bal-notes"><p><Icon icon={InformationCircleIcon} className="i s" /><span>{t("growth.join.sameLater")}</span></p></div>
            {!open ? null : signedIn ? <Accept code={code} /> : (
              <div className="cr-go"><Link href={`/account/sign-in?next=/invite/${code}`} className="btn w lg press">{t("signin.heading")}</Link></div>
            )}
          </section>
          {!open ? <CreditNote icon={InformationCircleIcon} action={<Link href="/search" className="btn w press wb-sm">{t("growth.invite.find")}</Link>}>{t("growth.join.paused")}</CreditNote> : null}
        </div>
        <div className="cr-side"><InviteRules offer={offer} /></div>
      </div>
    </CreditFrame>
  );
}
