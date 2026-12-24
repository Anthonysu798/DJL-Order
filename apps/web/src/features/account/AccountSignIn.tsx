// /account when signed out: the email people order with, then a code. The API answers alike for unknown emails, so this
// page explains how accounts are made instead of saying "no such account".
"use client";
import { useT } from "@maple/i18n";
import { TitlePage } from "../plain-page/index.ts";
import { SignInForm } from "../sign-in/index.ts";

export function AccountSignIn({ next, showDevMailbox }: { readonly next: string; readonly showDevMailbox: boolean }) {
  const t = useT();
  return (
    <TitlePage title={t("account.signIn.title")} lead={t("account.signIn.lead")}>
      <div className="max-w-[440px]">
        <SignInForm customer next={next} showDevMailbox={showDevMailbox} />
        <p className="mt-8 border-t border-line pt-5 text-[15px] text-ink-muted">{t("account.signIn.firstTime")}</p>
      </div>
    </TitlePage>
  );
}
