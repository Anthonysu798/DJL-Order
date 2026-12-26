// "Sign in to continue": what a customer page shows in its own place when the API answers 401. The API gives the same
// answer to a visitor who never signed in and to one whose session ran out, so this never says "you were signed out".
// It names the page that was being opened (from its address), and its one button leads to the sign-in page and back.
"use client";
import { useT } from "@maple/i18n";
import { Icon, SquareLock02Icon } from "@maple/ui";
import { pageBehind, signInHref } from "./gatePage.ts";
import { beat, StateFrame, StateIcon, StateLink } from "./StateFrame.tsx";

export interface SignInGateProps {
  /** Where to return after signing in: a path on this site. */
  readonly next: string;
  /** True outside the customer frame. */
  readonly standalone?: boolean;
}

export function SignInGate({ next, standalone = false }: SignInGateProps) {
  const t = useT();
  const page = pageBehind(next);
  return (
    <StateFrame photo="pizza" standalone={standalone}>
      <StateIcon icon={SquareLock02Icon} />
      <h1 className="ss-h rise">{t("gate.title")}</h1>
      <p className="ss-lead rise" style={beat(1)}>{t("gate.lead")}</p>
      {page ? (
        <div className="ss-ctx rise" style={beat(2)}>
          <span className="ic" aria-hidden="true"><Icon icon={page.icon} className="i" /></span>
          <p className="tx">{t(page.label)}<span>{t("gate.opening")}</span></p>
        </div>
      ) : null}
      <StateLink plain={standalone} href={signInHref(next)} className="btn k d lg press wb-wide ss-go rise" style={beat(3)}>{t("gate.signIn")}</StateLink>
      <p className="ss-2 rise" style={beat(4)}><StateLink plain={standalone} href="/" className="wb-lk">{t("gate.browse")}</StateLink></p>
    </StateFrame>
  );
}
