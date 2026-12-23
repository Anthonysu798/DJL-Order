// Sends the restaurant's refund or cancellation. A retried tap on the same choice reuses its Idempotency-Key; the order
// version makes sure a second screen can't refund the same thing (AGENTS §5).
"use client";
import type { OrderRefunds, RefundWantBody } from "@maple/contracts";
import { useRef, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import type { RefundReasonChoice } from "./refundModel.ts";

export type RefundProblem = "signIn" | "changed" | "refused" | "owner" | "offline" | "failed";
export type CannotReason = "ITEM_UNAVAILABLE" | "STORE_CLOSED" | "OTHER";

export function problemOf(e: unknown): RefundProblem {
  if (!(e instanceof ApiFailure)) return "failed";
  switch (e.code) {
    case "STEP_UP_REQUIRED": return "signIn";
    case "ORDER_CHANGED": return "changed";
    case "REFUND_NOT_ALLOWED": case "REFUND_EXCEEDS_CAPTURED": case "INVALID_TRANSITION": case "NOT_FOUND": return "refused";
    case "ROLE_NOT_ALLOWED": return "owner";
    case "OFFLINE": return "offline";
    default: return "failed";
  }
}

export function useMerchantRefund(orderId: string, onStale: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<RefundProblem | null>(null);
  const keys = useRef(new Map<string, string>());

  async function send<T>(path: `/v1/${string}`, body: object): Promise<T | null> {
    const intent = path + JSON.stringify(body);
    const key = keys.current.get(intent) ?? crypto.randomUUID();
    keys.current.set(intent, key);
    setBusy(true);
    setProblem(null);
    try {
      const r = await apiCall<T>("POST", path, body, { "Idempotency-Key": key });
      keys.current.delete(intent);
      return r;
    } catch (e) {
      const p = problemOf(e);
      setProblem(p);
      if (p !== "offline" && p !== "failed") keys.current.delete(intent);
      if (p === "changed" || p === "refused") onStale();
      return null;
    } finally {
      setBusy(false);
    }
  }
  const base = `/v1/merchant/orders/${orderId}` as const;
  return {
    busy, problem, clear: () => setProblem(null),
    refund: (version: number, want: RefundWantBody, reason: RefundReasonChoice) => send<OrderRefunds>(`${base}/refunds`, { expected_version: version, want, reason }),
    cannotFulfil: (version: number, reason: CannotReason) => send<unknown>(`${base}/cannot-fulfil`, { expected_version: version, reason }),
  };
}
