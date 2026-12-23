// Shared step chrome: heading, server notices, the form body, and Back / Save-and-continue.
"use client";
import type { OnboardingNotice } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button } from "@maple/ui";
import type { FormEvent, ReactNode } from "react";

interface Props {
  readonly title: string;
  readonly intro?: ReactNode;
  readonly notices?: readonly OnboardingNotice[];
  readonly error?: string | null;
  readonly busy?: boolean;
  readonly canContinue?: boolean;
  /** The step can't be acted on any more (store submitted): drop the primary button. */
  readonly finished?: boolean;
  readonly continueLabel?: string;
  readonly onBack?: () => void;
  readonly onSubmit: () => void;
  readonly children?: ReactNode;
}

export function StepFrame({ title, intro, notices = [], error, busy = false, canContinue = true, finished = false, continueLabel, onBack, onSubmit, children }: Props) {
  const t = useT();
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  return (
    <form onSubmit={submit} noValidate className="m-card flex flex-col gap-8 p-5 sm:p-10">
      <header className="flex flex-col gap-2">
        <h2 className="font-display text-[32px] leading-[1.05] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[48px]">{title}</h2>
        {intro ? <p className="max-w-prose text-[15px] text-ink-muted">{intro}</p> : null}
      </header>
      {notices.map((n) => <Banner key={n} tone="warning">{t(`onboarding.notice.${n}`)}</Banner>)}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {children ? <div className="flex flex-col gap-5">{children}</div> : null}
      <footer className="flex items-center justify-between gap-3 border-t border-line pt-5">
        {onBack ? <Button variant="ghost" flush="start" onClick={onBack} disabled={busy}>{t("onboarding.back")}</Button> : <span />}
        {finished ? null : <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!canContinue}>{continueLabel ?? t("onboarding.continue")}</Button>}
      </footer>
    </form>
  );
}
