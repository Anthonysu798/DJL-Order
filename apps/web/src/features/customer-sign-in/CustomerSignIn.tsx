// /account/sign-in: customers sign in, or make an account, with a code sent by email. Three steps on the split page
// (features/auth-wall): the email, the six digits, and for somebody new their name. No password, phone, Apple or Google:
// the emailed code is the one way that exists (SEC-014).
"use client";
import { useT } from "@maple/i18n";
import { AuthSplit } from "../auth-wall/index.ts";
import { CodeStep } from "./CodeStep.tsx";
import { DetailsStep } from "./DetailsStep.tsx";
import { EmailStep } from "./EmailStep.tsx";
import { LegalLink } from "./signInLines.tsx";
import { useSignIn } from "./useSignIn.ts";
import "./styles/sign-in.css";

export interface CustomerSignInProps {
  /** Where to go once signed in: already checked by `safeNext`. */
  readonly next: string;
  /** "" or the language this address starts with ("/fr"), which the links keep. */
  readonly base: string;
  /** Local development only: says where the code emails arrive. */
  readonly showDevMailbox: boolean;
}

export function CustomerSignIn({ next, base, showDevMailbox }: CustomerSignInProps) {
  const t = useT();
  const signIn = useSignIn({ next });
  const { step } = signIn.flow;
  // The same two figures the frame's receipt states (frame.receipt): what we charge, and what restaurants pay us.
  const fee = t("frame.receipt.feeAmount");
  const commission = t("frame.receipt.commissionAmount");
  const labels = { home: t("signin.page.home"), help: t("signin.page.help"), pauseWall: t("signin.page.pauseWall"), playWall: t("signin.page.playWall") };
  const footer = (
    <>
      <span>{t("signin.page.place")}</span><span className="sp" />
      <LegalLink base={base} page="terms">{t("signin.terms")}</LegalLink>
      <LegalLink base={base} page="privacy">{t("signin.page.privacy")}</LegalLink>
      <p className="wb-au-claim">{t("signin.page.claim", { fee, commission })}</p>
    </>
  );
  const note = (
    <>
      <h2>{t("signin.page.note")}</h2>
      <dl><div><dt>{fee}</dt><dd>{t("signin.page.feeNote")}</dd></div><div><dt>{commission}</dt><dd>{t("signin.page.commissionNote")}</dd></div></dl>
    </>
  );
  return (
    <AuthSplit labels={labels} footer={footer} note={note}>
      {step === "email" ? <EmailStep signIn={signIn} base={base} />
        : step === "code" ? <CodeStep signIn={signIn} showDevMailbox={showDevMailbox} />
        : <DetailsStep signIn={signIn} base={base} />}
    </AuthSplit>
  );
}
