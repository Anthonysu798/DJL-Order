// Runs one console change at a time. A change that needs a fresh code (specs/09 §1) is kept and sent again, as asked,
// once the code is accepted; nothing is sent twice otherwise.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";

/** Why a fee change can't go on (09 §6). COSIGN_REQUIRED is also a store's: the page that asks decides the words. */
const FEE_REASONS = ["NOTICE_REQUIRED", "NOTICE_TOO_LATE", "NO_NOTICE_NEEDED", "ALREADY_NOTIFIED", "FEE_PENDING", "FEE_SCHEDULED", "FEE_OVER", "DECIDED"] as const;

/** Credits (09 §6.1). */
const CREDIT_REASONS = ["ALREADY_WAITING", "REFERENCE_USED", "TOO_MUCH", "ADMIN_REQUIRED", "ASKER_NOT_ALLOWED", "STALE", "EARNING_OFF"] as const;

function messageFor(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  const fee = FEE_REASONS.find((r) => r === e.details["reason"]);
  if (fee) return `tools.errors.${fee}`;
  const credit = CREDIT_REASONS.find((r) => r === e.details["reason"]);
  if (credit) return `growthConsole.errors.${credit}`;
  if (e.details["reason"] === "STOPS_OPEN") return "admin.errors.manyStops";
  if (e.details["reason"] === "COSIGN_REQUIRED") return "admin.errors.sameReviewer";
  if (Array.isArray(e.details["blockers"])) return "admin.errors.blocked";
  if (e.code === "REVISION_CONFLICT") return "admin.errors.conflict";
  if (e.code === "DELIVERY_OUTCOME_UNKNOWN") return "admin.errors.courierUnknown";
  if (e.code === "INVALID_TRANSITION") return "admin.errors.transition";
  if (e.code === "NOT_FOUND") return "tools.errors.notFound";
  if (e.code === "RATE_LIMITED") return "admin.errors.rate";
  if (e.code === "ROLE_NOT_ALLOWED") return "shell.errors.roleNotAllowed";
  return "shell.errors.actionFailed";
}
const stale = (e: unknown) => e instanceof ApiFailure && (e.code === "REVISION_CONFLICT" || e.code === "INVALID_TRANSITION");

export interface AdminAction {
  readonly busy: boolean;
  readonly error: string | null;
  readonly needsCode: boolean;
  /** Resolves true when the work went through. */
  readonly run: (work: () => Promise<void>) => Promise<boolean>;
  readonly afterCode: () => Promise<boolean>;
  readonly dropCode: () => void;
  readonly clear: () => void;
}

export function useAdminAction(onStale?: () => void): AdminAction {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const waiting = useRef<(() => Promise<void>) | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "STEP_UP_REQUIRED") {
        waiting.current = work;
        setNeedsCode(true);
      } else {
        setError(t(messageFor(e)));
        if (stale(e)) onStale?.();
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  const take = () => { const w = waiting.current; waiting.current = null; setNeedsCode(false); return w; };
  return {
    busy, error, needsCode, run, clear: () => setError(null), dropCode: () => { take(); },
    afterCode: async () => { const w = take(); return w ? run(w) : false; },
  };
}
