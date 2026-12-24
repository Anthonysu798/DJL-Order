// /invite/{code}: what a friend sees. Before sign-in only the offer and its rules; the code is checked once they are signed in, so a
// stranger can't learn whose link it is.
"use client";
import type { GrowthOffer } from "@maple/contracts";
import { formatCents, useLocale, useT, type MessageKey } from "@maple/i18n";
import { Button, buttonVariants, Notice, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiCall } from "../api/index.ts";
import { TitlePage } from "../plain-page/index.ts";
import { SignInForm, SignUpForm } from "../sign-in/index.ts";
import { InviteRules } from "./InviteRules.tsx";
import { joinProblem } from "./inviteProblem.ts";

interface Props { readonly code: string; readonly offer: GrowthOffer; readonly signedIn: boolean; readonly showDevMailbox: boolean }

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
      <Notice tone="warning" role="alert" action={<Link href={already ? "/account/invite" : "/search"} className={buttonVariants({ variant: "secondary", size: "sm", shape: "key", className: "min-h-11" })}>{t(already ? "growth.join.seeInvite" : "growth.invite.find")}</Link>}>
        {t(problem)}
      </Notice>
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      {problem ? <Notice tone="danger" role="alert">{t(problem)}</Notice> : null}
      <Button variant="primary" shape="key" size="lg" busy={busy} onClick={() => void accept()}>{t("growth.join.accept")}</Button>
    </div>
  );
}

export function JoinPage({ code, offer, signedIn, showDevMailbox }: Props) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState<"new" | "have">("new");
  const next = `/invite/${code}`;
  const open = offer.invitations === "OPEN";
  return (
    <TitlePage title={t("growth.join.title")} lead={t("growth.join.lead", { min: formatCents(offer.min_food_cents, locale), amount: formatCents(offer.each_cents, locale) })}
      note={<p className="text-sm text-ink-subtle">{t("growth.join.sameLater")}</p>}>
      {!open ? <Notice action={<Link href="/search" className={buttonVariants({ variant: "secondary", size: "sm", shape: "key", className: "min-h-11" })}>{t("growth.invite.find")}</Link>}>{t("growth.join.paused")}</Notice>
        : signedIn ? <Accept code={code} /> : (
          <div className="max-w-[440px]">
            <ViewTabs label={t("growth.join.title")} value={tab} onValueChange={(v) => setTab(v === "have" ? "have" : "new")} tabs={[{ value: "new", label: t("growth.join.newHere") }, { value: "have", label: t("growth.join.haveAccount") }]}>
              <ViewPanel value={tab} className="pt-6">
                {tab === "new" ? <SignUpForm customer next={next} showDevMailbox={showDevMailbox} /> : <SignInForm customer next={next} showDevMailbox={showDevMailbox} />}
              </ViewPanel>
            </ViewTabs>
          </div>
        )}
      <div className="mt-8 border-t border-line pt-8"><InviteRules offer={offer} /></div>
    </TitlePage>
  );
}
