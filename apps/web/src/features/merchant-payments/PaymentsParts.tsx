// Shared pieces: the card-payments status chip with requirements due, problem banners, and the mock account panel.
"use client";
import type { PaymentsReadinessView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, Icon, Panel, Skeleton, StatusChip } from "@maple/ui";
import Link from "next/link";
import { cardStatusTone, type PaymentsProblem } from "./paymentsModel.ts";

export function ReadinessSummary({ view }: { readonly view: PaymentsReadinessView }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
        <span className="font-medium">{t("payments.status.label")}</span>
        <StatusChip tone={cardStatusTone(view.card_payments)}>{t(`payments.status.${view.card_payments}`)}</StatusChip>
      </p>
      {view.requirements_due.length > 0 ? (
        // Only that something is missing: Stripe's own form or notice beside this names each item in plain words.
        <p className="flex items-start gap-2 text-[15px] text-ink"><Icon icon={AlertIcon} size={16} className="mt-1 shrink-0 text-warning" />{t("payments.requirements.title")}</p>
      ) : null}
    </div>
  );
}

export function ProblemBanner({ problem, next, onRetry }: { readonly problem: PaymentsProblem; readonly next: "/onboarding" | "/m/finance"; readonly onRetry?: () => void }) {
  const t = useT();
  const action = problem.signIn
    ? <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm font-medium text-ink underline underline-offset-4">{t("payments.errors.signIn")}</Link>
    : onRetry ? <Button size="sm" onClick={onRetry}>{t("common.actions.retry")}</Button> : undefined;
  return <div role="alert"><Banner tone={problem.signIn ? "warning" : "danger"} action={action}>{t(problem.key)}</Banner></div>;
}

export function ReadinessSkeleton() {
  const t = useT();
  return <div aria-busy className="flex flex-col gap-3"><span className="sr-only" role="status">{t("payments.loading")}</span><Skeleton className="h-7 w-48" /><Skeleton className="h-24 rounded-md" /></div>;
}

/** Dev/test (PAYMENTS_ADAPTER=mock): says so in its title and beside it. */
export function MockAccountPanel({ view, body }: { readonly view: PaymentsReadinessView; readonly body?: string }) {
  const t = useT();
  return (
    <Panel title={t("payments.mock.title")} actions={<span className="text-sm text-ink-subtle">{t("payments.mock.badge")}</span>}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-muted">{body ?? t("payments.mock.body")}</p>
        <ReadinessSummary view={view} />
      </div>
    </Panel>
  );
}
