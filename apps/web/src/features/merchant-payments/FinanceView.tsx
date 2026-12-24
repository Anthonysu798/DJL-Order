// /m/finance (04 §2, 08 §8): the period figures, statements and disputed orders (managers may look), then for the owner Stripe's notification banner on top, then payments and disputes as embedded components; payouts
// (bank account, schedule) mount separately because they need a recent sign-in (AGENTS §5). Not connected, or Stripe still needs details → "Get paid" right here (onboarding is for stores that aren't open yet). Mock provider → a labelled test panel.
"use client";
import { useT } from "@maple/i18n";
import { Banner, PageBody, Panel } from "@maple/ui";
import { ConnectDisputesList, ConnectNotificationBanner, ConnectPayments, ConnectPayouts } from "@stripe/react-connect-js";
import type { ReactNode } from "react";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { ConnectEmbed } from "./ConnectEmbed.tsx";
import { DisputeList } from "./DisputeList.tsx";
import { FeeNotice } from "./FeeNotice.tsx";
import { FinanceFigures, Statements } from "./FinanceFigures.tsx";
import type { Component } from "./paymentsApi.ts";
import { PayoutList } from "./PayoutList.tsx";
import { MockAccountPanel, ProblemBanner, ReadinessSkeleton, ReadinessSummary } from "./PaymentsParts.tsx";
import { PaymentsSetup } from "./PaymentsSetup.tsx";
import { StoreCreditsPanel } from "./StoreCreditsPanel.tsx";
import { usePaymentsReadiness } from "./usePaymentsReadiness.ts";

const FINANCE: readonly Component[] = ["notification_banner", "payments", "disputes_list"];
const PAYOUTS: readonly Component[] = ["payouts"];

export function FinanceView() {
  const t = useT();
  const { store, role } = useStore();
  return (
    <>
      <MerchantHeader title={t("shell.nav.finance")} />
      <PageBody>
        {role === "STAFF" ? <Banner tone="info">{t("shell.errors.roleNotAllowed")}</Banner> : (
          <div key={store.id} className="flex flex-col gap-6">
            <FeeNotice />
            <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_360px]"><FinanceFigures storeId={store.id} /><Statements storeId={store.id} /></div>
            <StoreCreditsPanel storeId={store.id} />
            <DisputeList storeId={store.id} />
            {role === "OWNER" ? <FinanceBody storeId={store.id} /> : null}
          </div>
        )}
      </PageBody>
    </>
  );
}

function FinanceBody({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const { state, reload } = usePaymentsReadiness(storeId);
  if (state.kind === "loading") return <ReadinessSkeleton />;
  if (state.kind === "problem") return <ProblemBanner problem={state.problem} next="/m/finance" onRetry={() => void reload()} />;
  const view = state.view;
  const mock = <MockAccountPanel view={view} body={t("payments.finance.mockBody")} />;
  if (view.connected && view.provider === "mock") return <div className="flex flex-col gap-6"><PayoutList storeId={storeId} />{mock}</div>;
  const active = view.card_payments === "active";
  return (
    <div className="flex flex-col gap-6">
      {active ? <ReadinessSummary view={view} /> : <PaymentsSetup storeId={storeId} next="/m/finance" onChange={() => void reload(true)} />}
      {view.connected ? <PayoutList storeId={storeId} /> : null}
      {view.connected ? <FinancePanels storeId={storeId} banner={active} mock={mock} /> : null}
    </div>
  );
}

/** `banner`: Stripe's notices, unless the setup above already shows them. */
function FinancePanels({ storeId, banner, mock }: { readonly storeId: string; readonly banner: boolean; readonly mock: ReactNode }) {
  const t = useT();
  return (
    <>
      <ConnectEmbed storeId={storeId} components={FINANCE} mock={mock}>
        <div className="flex flex-col gap-6">
          {banner ? <ConnectNotificationBanner /> : null}
          <Panel title={t("payments.finance.payments")}><ConnectPayments /></Panel>
          <Panel title={t("payments.finance.disputes")}><ConnectDisputesList /></Panel>
        </div>
      </ConnectEmbed>
      <Panel title={t("payments.finance.payouts")}>
        <ConnectEmbed storeId={storeId} components={PAYOUTS} mock={mock}><ConnectPayouts /></ConnectEmbed>
      </Panel>
    </>
  );
}
