// Runs one console change at a time. A change that needs a fresh code (specs/09 §1) is kept and sent again, as asked,
// once the code is accepted; nothing is sent twice otherwise.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";

/** Why a change was refused, by the `reason` the API gives: fees (09 §6), credits (09 §6.1), stores and stops (09 §2), places (09 §3.4). */
const BY_REASON: Readonly<Record<string, MessageKey>> = {
  NOTICE_REQUIRED: "tools.errors.NOTICE_REQUIRED", NOTICE_TOO_LATE: "tools.errors.NOTICE_TOO_LATE", NO_NOTICE_NEEDED: "tools.errors.NO_NOTICE_NEEDED", ALREADY_NOTIFIED: "tools.errors.ALREADY_NOTIFIED",
  FEE_PENDING: "tools.errors.FEE_PENDING", FEE_SCHEDULED: "tools.errors.FEE_SCHEDULED", FEE_OVER: "tools.errors.FEE_OVER", DECIDED: "tools.errors.DECIDED",
  ALREADY_WAITING: "growthConsole.errors.ALREADY_WAITING", REFERENCE_USED: "growthConsole.errors.REFERENCE_USED", TOO_MUCH: "growthConsole.errors.TOO_MUCH", ADMIN_REQUIRED: "growthConsole.errors.ADMIN_REQUIRED",
  ASKER_NOT_ALLOWED: "growthConsole.errors.ASKER_NOT_ALLOWED", STALE: "growthConsole.errors.STALE", EARNING_OFF: "growthConsole.errors.EARNING_OFF",
  STOPS_OPEN: "admin.errors.manyStops", SAFETY_STOP: "admin.errors.stopOpen", ORDERS_LEFT: "safety.staff.needAll", ORDERS_WAITING: "safety.staff.needAll",
  ALREADY_CLEARED: "admin.errors.alreadyCleared", NOT_CLEARED: "admin.errors.notCleared", CHECKLIST: "admin.errors.checklist", PLACE_OPEN: "admin.errors.placeOpen",
  NOT_OPEN_THERE: "admin.errors.notOpenThere", OWN_RESET: "admin.errors.ownReset", APPROVAL_WAITING: "admin.errors.approvalWaiting",
  // The first try under this key ended without a word, so nobody knows yet whether it was saved (09 §12).
  IN_PROGRESS: "admin.errors.unsure",
  // The same person twice, or someone tied to the restaurant or the invitation. A page that knows which says so itself.
  COSIGN_REQUIRED: "admin.errors.secondPerson",
};
/** By the API's code, when no reason came with it. OFFLINE is the browser's own: no network, or no answer in time. */
const BY_CODE: Readonly<Record<string, MessageKey>> = {
  REVISION_CONFLICT: "admin.errors.conflict", DELIVERY_OUTCOME_UNKNOWN: "admin.errors.courierUnknown", INVALID_TRANSITION: "admin.errors.transition", NOT_FOUND: "tools.errors.notFound",
  RATE_LIMITED: "admin.errors.rate", ROLE_NOT_ALLOWED: "admin.errors.role", CSRF_FAILED: "admin.errors.reload", RETRYABLE: "admin.errors.busy", INTERNAL: "admin.errors.unsure",
  OFFLINE: "admin.errors.offline", IDEMPOTENCY_CONFLICT: "admin.errors.sentTwice", PAYLOAD_TOO_LARGE: "admin.errors.tooLong",
  REFUND_EXCEEDS_CAPTURED: "admin.errors.refundTooMuch", REFUND_NOT_ALLOWED: "admin.errors.refundNotAllowed",
};
/** A page's own words for a reason or a code, where the shared ones would be vague ("Nobody is waiting there"). */
export type OwnWords = Readonly<Record<string, MessageKey>>;

/** "Not accepted" without a field named is the API's way of saying the thing is already done (09 §4). */
const noField = (e: ApiFailure) => e.code === "VALIDATION_FAILED" && e.details["fields"] === undefined && e.details["field"] === undefined;

function messageFor(e: unknown, own: OwnWords): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  const reason = e.details["reason"];
  if (typeof reason === "string" && Object.hasOwn(own, reason)) return own[reason] ?? "shell.errors.actionFailed";
  if (typeof reason === "string" && Object.hasOwn(BY_REASON, reason)) return BY_REASON[reason] ?? "shell.errors.actionFailed";
  if (Array.isArray(e.details["blockers"])) return "admin.errors.blocked";
  if (Object.hasOwn(own, e.code)) return own[e.code] ?? "shell.errors.actionFailed";
  if (e.code === "VALIDATION_FAILED") return noField(e) ? "admin.errors.transition" : "admin.errors.invalid";
  return (Object.hasOwn(BY_CODE, e.code) ? BY_CODE[e.code] : undefined) ?? "shell.errors.actionFailed";
}
const stale = (e: unknown) => e instanceof ApiFailure && (e.code === "REVISION_CONFLICT" || e.code === "INVALID_TRANSITION" || noField(e));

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

const NO_WORDS: OwnWords = {};

export function useAdminAction(onStale?: () => void, own: OwnWords = NO_WORDS): AdminAction {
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
        setError(t(messageFor(e, own)));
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
