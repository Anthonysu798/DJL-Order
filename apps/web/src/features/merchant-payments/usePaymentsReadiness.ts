// Reads the store's payments readiness and runs "Connect payments" (one Idempotency-Key per attempt, reused on retry).
"use client";
import type { PaymentsReadinessView } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { paymentsApi } from "./paymentsApi.ts";
import { paymentsProblem, type PaymentsProblem } from "./paymentsModel.ts";

export type ReadinessState =
  | { readonly kind: "loading" }
  | { readonly kind: "problem"; readonly problem: PaymentsProblem }
  | { readonly kind: "ready"; readonly view: PaymentsReadinessView };

const toProblem = (e: unknown) => paymentsProblem(e instanceof ApiFailure ? e.code : "INTERNAL");

export function usePaymentsReadiness(storeId: string) {
  const [state, setState] = useState<ReadinessState>({ kind: "loading" });
  const [connecting, setConnecting] = useState(false);
  const [connectProblem, setConnectProblem] = useState<PaymentsProblem | null>(null);
  const connectKey = useRef<string | null>(null);

  /** `quiet` keeps what's on screen (and any mounted Stripe components) while re-reading. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setState({ kind: "loading" });
    try {
      setState({ kind: "ready", view: await paymentsApi.readiness(storeId) });
    } catch (e) {
      if (!quiet) setState({ kind: "problem", problem: toProblem(e) });
    }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  const connect = useCallback(async () => {
    connectKey.current ??= crypto.randomUUID();
    setConnecting(true);
    setConnectProblem(null);
    try {
      const view = await paymentsApi.connect(storeId, connectKey.current);
      connectKey.current = null;
      setState({ kind: "ready", view });
    } catch (e) {
      setConnectProblem(toProblem(e));
    } finally {
      setConnecting(false);
    }
  }, [storeId]);

  return { state, reload: load, connect, connecting, connectProblem };
}
