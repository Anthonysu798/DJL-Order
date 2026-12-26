// Shared step chrome: heading, server notices, the list of what to fix, the form body, and Back / Save-and-continue.
// The browser's own validation is off (noValidate): every problem is said in our words, in red (fields/).
"use client";
import type { OnboardingNotice } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, Icon } from "@maple/ui";
import type { FormEvent, ReactNode } from "react";
import type { Problem } from "./fields/useChecks.ts";
import { Crew } from "./pixel/Pixels.tsx";

interface Props {
  readonly title: string;
  readonly intro?: ReactNode;
  readonly notices?: readonly OnboardingNotice[];
  readonly error?: string | null;
  /** Fields still wrong after the button was pressed; each line jumps to its field. */
  readonly problems?: readonly Problem[];
  readonly busy?: boolean;
  readonly canContinue?: boolean;
  /** The step can't be acted on any more (store submitted): drop the primary button. */
  readonly finished?: boolean;
  readonly continueLabel?: string;
  readonly onBack?: (() => void) | undefined;
  readonly onSubmit: () => void;
  readonly children?: ReactNode;
}

function FixList({ problems }: { readonly problems: readonly Problem[] }) {
  const t = useT();
  return (
    <div role="alert" className="rounded-sm border border-danger bg-danger-wash px-4 py-3.5 text-[15px]">
      <p className="flex items-center gap-2 font-medium text-danger"><Icon icon={AlertIcon} size={18} className="shrink-0" />{t("onboarding.fix")}</p>
      <ul className="mt-2 flex flex-col ps-[26px]">
        {problems.map((p) => (
          <li key={p.id}>
            <a href={`#${p.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(p.id)?.focus(); }}
              className="inline-block py-2.5 text-ink underline decoration-danger underline-offset-4 hover:text-danger">{p.message}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StepFrame({ title, intro, notices = [], error, problems = [], busy = false, canContinue = true, finished = false, continueLabel, onBack, onSubmit, children }: Props) {
  const t = useT();
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-7 rounded-[20px] border border-line bg-surface p-5 sm:p-9">
      <header className="flex flex-col gap-2">
        <h2 className="ob-title text-[30px] leading-[1.08] font-semibold tracking-[-0.025em] text-balance text-ink sm:text-[40px]">{title}</h2>
        {intro ? <p className="max-w-prose text-[15px] text-ink-muted">{intro}</p> : null}
      </header>
      {notices.map((n) => <Banner key={n} tone="warning">{t(`onboarding.notice.${n}`)}</Banner>)}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {problems.length > 0 ? <FixList problems={problems} /> : null}
      {children ? <div className="flex flex-col gap-5">{children}</div> : null}
      <footer className="flex items-end justify-between gap-3 border-t border-line pt-9">
        {onBack ? <Button variant="ghost" flush="start" onClick={onBack} disabled={busy}>{t("onboarding.back")}</Button> : <span />}
        {finished ? null : (
          <span className="relative inline-flex">
            <Crew className="ob-perch" />
            <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!canContinue} className="ob-go">{continueLabel ?? t("onboarding.continue")}</Button>
          </span>
        )}
      </footer>
    </form>
  );
}
