// Runs one checkout write at a time: busy flag (blocks double submit, UX-006-3), one Idempotency-Key per action,
// and errors turned into the page's notice or state (07 UX-006 states table).
"use client";
import { useT } from "@maple/i18n";
import { useCallback, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { payProblem, type LoadProblem } from "./checkoutErrors.ts";
import type { ActionKeys } from "./checkoutModel.ts";

export type Busy = "pay" | "refresh" | "tip" | "cutlery" | "contact" | "address" | "abandon" | "mock" | null;
export interface Notice { readonly tone: "danger" | "warning" | "info"; readonly text: string }

interface Options {
  readonly keys: ActionKeys;
  readonly storeName: string;
  readonly onProblem: (p: LoadProblem) => void;
  readonly onQuoteExpired: () => void;
  readonly onNotSelling: () => void;
}

export function useActionRunner({ keys, storeName, onProblem, onQuoteExpired, onNotSelling }: Options) {
  const t = useT();
  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const fail = useCallback((e: unknown) => {
    const code = e instanceof ApiFailure ? e.code : "INTERNAL";
    const p = payProblem(code, e instanceof ApiFailure ? e.status : 0);
    if (p.kind === "checkout-expired") { onProblem("expired"); return; }
    if (p.kind === "link-invalid") { onProblem("link-invalid"); return; }
    if (p.kind === "quote-expired") { onQuoteExpired(); setNotice({ tone: "warning", text: t(p.key) }); return; }
    if (p.kind === "not-selling") { onNotSelling(); setNotice({ tone: "danger", text: t(p.key) }); return; }
    if (p.kind === "offline") { setNotice({ tone: "warning", text: t(p.key) }); return; }
    const requestId = e instanceof ApiFailure ? e.requestId : null;
    const support = p.supportCode && requestId ? ` ${t("checkout.errors.supportCode", { code: requestId })}` : "";
    setNotice({ tone: "danger", text: `${t(p.key, { store: storeName })}${support}` });
  }, [t, storeName, onProblem, onQuoteExpired, onNotSelling]);

  /** `action` names the user action + payload; a retry of the same action reuses its key. */
  const run = useCallback(async (name: Exclude<Busy, null>, action: string, fn: (key: string) => Promise<void>) => {
    setBusy(name);
    setNotice(null);
    try {
      await fn(keys.keyFor(action));
      keys.settle(action);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }, [keys, fail]);

  return { busy, notice, setNotice, run };
}
