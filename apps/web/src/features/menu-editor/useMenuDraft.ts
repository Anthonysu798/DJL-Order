// Menu draft state for the editor: every write goes to the API and the server's draft replaces local state.
// A REVISION_CONFLICT (someone else edited) reloads the latest draft and says so (specs/02 §12, 08 §6).
"use client";
import type { AvailabilityEntry, AvailabilityRequest, DraftOperation, DraftResponse, MenuCsvImportResponse, PublishResponse } from "@maple/contracts";
import { useCallback, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import type { MessageKey } from "@maple/i18n";

export type SoldOutUntil = AvailabilityRequest["until"];

export function useMenuDraft(storeId: string, initial: DraftResponse, initialSoldOut: readonly AvailabilityEntry[]) {
  const [draft, setDraft] = useState(initial);
  const [soldOut, setSoldOut] = useState(initialSoldOut);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "danger" | "info"; key: MessageKey } | null>(null);
  const base = `/v1/merchant/stores/${storeId}` as const;

  const reload = useCallback(async () => {
    setDraft(await apiCall<DraftResponse>("GET", `${base}/menu/draft`));
  }, [base]);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | ApiFailure> => {
    setPending(true);
    setNotice(null);
    try {
      return await fn();
    } catch (e) {
      const failure = e instanceof ApiFailure ? e : new ApiFailure(0, "INTERNAL", "failed");
      if (failure.code === "REVISION_CONFLICT") {
        await reload().catch(() => undefined);
        setNotice({ tone: "info", key: "menu.errors.conflict" });
      }
      return failure;
    } finally {
      setPending(false);
    }
  }, [reload]);

  const edit = useCallback((operations: DraftOperation[]) => run(async () => {
    const next = await apiCall<DraftResponse>("PATCH", `${base}/menu/draft`, { expected_hash: draft.content_hash, operations });
    setDraft(next);
    return next;
  }), [base, draft.content_hash, run]);

  const importCsv = useCallback((file: File) => run(async () => {
    const r = await apiCall<MenuCsvImportResponse>("POST", `${base}/menu/import/csv`, file);
    setDraft(r.draft);
    return r;
  }), [base, run]);

  const publish = useCallback((confirmPriceJumps: string[], idempotencyKey: string) => run(async () => {
    const r = await apiCall<PublishResponse>("POST", `${base}/menu/publish`,
      { draft_version_id: draft.draft_version_id, confirm_price_jumps: confirmPriceJumps }, { "Idempotency-Key": idempotencyKey });
    await reload();
    return r;
  }), [base, draft.draft_version_id, reload, run]);

  const discard = useCallback(() => run(async () => {
    await apiCall("DELETE", `${base}/menu/draft`);
    await reload();
  }), [base, reload, run]);

  const markSoldOut = useCallback((kind: AvailabilityEntry["kind"], stableKey: string, until: SoldOutUntil) => run(async () => {
    const r = await apiCall<{ entry: AvailabilityEntry | null }>("PUT", `${base}/availability`, { kind, stable_key: stableKey, until });
    setSoldOut((list) => [...list.filter((e) => !(e.kind === kind && e.stable_key === stableKey)), ...(r.entry ? [r.entry] : [])]);
  }), [base, run]);

  return { draft, soldOut, pending, notice, setNotice, edit, importCsv, publish, discard, markSoldOut };
}
