// Mounts Stripe Connect embedded components (04 §2) for one store. The first Account Session tells us the provider:
// 'stripe' → Connect.js themed from our tokens; 'mock' → the caller's labelled test panel, no Stripe script.
// Docs: https://docs.stripe.com/connect/get-started-connect-embedded-components
"use client";
import { useLocale, useT } from "@maple/i18n";
import { Banner, Button, Skeleton } from "@maple/ui";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js";
import { ConnectComponentsProvider } from "@stripe/react-connect-js";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { connectAppearance, readThemeTokens, stripeLocale } from "../stripe-ui/index.ts";
import { ApiFailure } from "../api/index.ts";
import { paymentsApi, type Component } from "./paymentsApi.ts";
import { paymentsProblem, type PaymentsProblem } from "./paymentsModel.ts";
import { ProblemBanner } from "./PaymentsParts.tsx";

type EmbedState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "signIn"; readonly problem: PaymentsProblem }
  | { readonly kind: "mock" }
  | { readonly kind: "stripe"; readonly instance: StripeConnectInstance };

interface Props {
  readonly storeId: string;
  readonly components: readonly Component[];
  readonly mock: ReactNode;
  readonly children: ReactNode;
}

export function ConnectEmbed({ storeId, components, mock, children }: Props) {
  const t = useT();
  const locale = useLocale();
  const [state, setState] = useState<EmbedState>({ kind: "loading" });
  const started = useRef(false);

  const start = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const first = await paymentsApi.accountSession(storeId, components);
      if (first.provider === "mock") { setState({ kind: "mock" }); return; }
      if (!first.publishable_key) { setState({ kind: "failed" }); return; }
      let pending: string | null = first.client_secret;
      const instance = loadConnectAndInitialize({
        publishableKey: first.publishable_key,
        // Hand over the secret we already have once; later calls (session refresh) fetch a fresh one.
        fetchClientSecret: async () => {
          const secret = pending ?? (await paymentsApi.accountSession(storeId, components)).client_secret;
          pending = null;
          return secret;
        },
        appearance: connectAppearance(readThemeTokens()),
        locale: stripeLocale(locale),
      });
      setState({ kind: "stripe", instance });
    } catch (e) {
      // Payouts and account settings need a sign-in from the last 10 minutes (AGENTS §5): ask for it, don't just fail.
      const problem = paymentsProblem(e instanceof ApiFailure ? e.code : "INTERNAL");
      setState(problem.signIn ? { kind: "signIn", problem } : { kind: "failed" });
    }
  }, [storeId, components, locale]);

  useEffect(() => {
    if (started.current) return; // one Account Session per mount, even under React's dev double-invoke
    started.current = true;
    void start();
  }, [start]);

  if (state.kind === "loading") return <div aria-busy className="flex flex-col gap-3"><span className="sr-only" role="status">{t("payments.embedLoading")}</span><Skeleton className="h-12" /><Skeleton className="h-48 rounded-md" /></div>;
  if (state.kind === "failed") {
    return <Banner tone="danger" action={<Button size="sm" onClick={() => void start()}>{t("common.actions.retry")}</Button>}>{t("payments.embedFailed")}</Banner>;
  }
  if (state.kind === "signIn") return <ProblemBanner problem={state.problem} next="/m/finance" />;
  if (state.kind === "mock") return <>{mock}</>;
  return <ConnectComponentsProvider connectInstance={state.instance}>{children}</ConnectComponentsProvider>;
}
