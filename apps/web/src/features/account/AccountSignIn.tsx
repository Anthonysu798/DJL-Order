// /account when signed out: the email people order with, then a code. The API answers alike for unknown emails, so this
// page explains how accounts are made instead of saying "no such account".
"use client";
import { useT } from "@maple/i18n";
import { SignInForm } from "../sign-in/index.ts";

export function AccountSignIn({ next, showDevMailbox }: { readonly next: string; readonly showDevMailbox: boolean }) {
  const t = useT();
  return (
    <main id="main" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-4 py-10 pb-16 sm:px-6 sm:py-16">
      <h1 className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[52px]">{t("account.signIn.title")}</h1>
      <p className="mt-3 mb-8 text-base text-ink-muted">{t("account.signIn.lead")}</p>
      <SignInForm customer next={next} showDevMailbox={showDevMailbox} />
      <p className="mt-8 text-[15px] text-ink-muted">{t("account.signIn.firstTime")}</p>
    </main>
  );
}
