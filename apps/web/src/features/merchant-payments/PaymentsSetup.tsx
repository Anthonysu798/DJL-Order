// "Get paid" in onboarding step 6 and on /m/finance (08 §3, 04 §2): connect a Stripe account, then finish Stripe's embedded onboarding
// with the required notification banner on top. Mock provider → a labelled test account panel instead.
"use client";
import { useT } from "@maple/i18n";
import { Banner, Button, FinanceIcon } from "@maple/ui";
import { ConnectAccountOnboarding, ConnectNotificationBanner } from "@stripe/react-connect-js";
import { useState } from "react";
import { ConnectEmbed } from "./ConnectEmbed.tsx";
import type { Component } from "./paymentsApi.ts";
import { MockAccountPanel, ProblemBanner, ReadinessSkeleton, ReadinessSummary } from "./PaymentsParts.tsx";
import { usePaymentsReadiness } from "./usePaymentsReadiness.ts";

const ONBOARDING: readonly Component[] = ["account_onboarding", "notification_banner"];

interface Page {
  /** Where to come back to after signing in again. */
  readonly next?: "/onboarding" | "/m/finance";
  /** The account was connected, or its owner left Stripe's form: the page around this may have more to show. */
  readonly onChange?: () => void;
}

export function PaymentsSetup({ storeId, ...page }: Page & { readonly storeId: string | null }) {
  const t = useT();
  if (!storeId) return <Banner tone="info">{t("payments.noStore")}</Banner>;
  return <SetupFor storeId={storeId} {...page} />;
}

function SetupFor({ storeId, next = "/onboarding", onChange }: Page & { readonly storeId: string }) {
  const t = useT();
  const { state, reload, connect, connecting, connectProblem } = usePaymentsReadiness(storeId);
  const [exited, setExited] = useState(false);
  if (state.kind === "loading") return <ReadinessSkeleton />;
  if (state.kind === "problem") return <ProblemBanner problem={state.problem} next={next} onRetry={() => void reload()} />;
  const view = state.view;
  if (!view.connected) {
    return (
      <section aria-labelledby="payments-connect" className="flex flex-col gap-3 border-t border-line pt-4">
        <h3 id="payments-connect" className="font-display text-[17px] font-medium text-ink">{t("payments.connect.title")}</h3>
        <p className="max-w-prose text-[15px] text-ink-muted">{t("payments.connect.body")}</p>
        {connectProblem ? <ProblemBanner problem={connectProblem} next={next} /> : null}
        {/* Secondary: the step's own "Save and continue" stays the one primary button (docs/DESIGN.md). */}
        <div><Button variant="secondary" icon={FinanceIcon} busy={connecting} onClick={() => void connect().then(onChange)}>{t("payments.connect.action")}</Button></div>
      </section>
    );
  }
  if (view.provider === "mock") return <MockAccountPanel view={view} />;
  return (
    <div className="flex flex-col gap-5">
      <ReadinessSummary view={view} />
      {exited ? <Banner tone="info">{t("payments.onboarding.exited")}</Banner> : null}
      <ConnectEmbed storeId={storeId} components={ONBOARDING} mock={<MockAccountPanel view={view} />}>
        <div className="flex flex-col gap-4">
          <ConnectNotificationBanner />
          <section aria-label={t("payments.onboarding.title")}>
            <ConnectAccountOnboarding onExit={() => { setExited(true); void reload(true).then(onChange); }} />
          </section>
        </div>
      </ConnectEmbed>
    </div>
  );
}
