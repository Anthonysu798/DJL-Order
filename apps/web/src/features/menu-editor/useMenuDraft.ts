// Menu draft state for the editor: every write goes to the API and the server's draft replaces local state.
// A REVISION_CONFLICT (someone else edited) reloads the latest draft and says so (specs/02 §12, 08 §6).
"use client";
import type { AvailabilityEntry, AvailabilityRequest, DraftOperation, DraftResponse, MenuCsvImportResponse, MenuImageUploadResponse, PublishResponse } from "@maple/contracts";
import { menuImageHash } from "@maple/contracts";
import { useCallback, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { useT } from "@maple/i18n";
import { toast } from "@maple/ui";

export type SoldOutUntil = AvailabilityRequest["until"];

export function useMenuDraft(storeId: string, initial: DraftResponse, initialSoldOut: readonly AvailabilityEntry[]) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  const [soldOut, setSoldOut] = useState(initialSoldOut);
  const [pending, setPending] = useState(false);
  const base = `/v1/merchant/stores/${storeId}` as const;

  const reload = useCallback(async () => {
    setDraft(await apiCall<DraftResponse>("GET", `${base}/menu/draft`));
  }, [base]);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | ApiFailure> => {
    setPending(true);
    try {
      return await fn();
    } catch (e) {
      const failure = e instanceof ApiFailure ? e : new ApiFailure(0, "INTERNAL", "failed");
      if (failure.code === "REVISION_CONFLICT") {
        await reload().catch(() => undefined);
        toast({ tone: "info", title: t("menu.errors.conflict") });
      }
      return failure;
    } finally {
      setPending(false);
    }
  }, [reload, t]);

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

  /** Not through `run`: the photo field shows its own progress and problems, and the draft is untouched until Save (CAT-016). */
  const uploadImage = useCallback(async (file: File) => (await apiCall<MenuImageUploadResponse>("POST", `${base}/menu/images`, file)).image_url, [base]);

  /** Where the dashboard loads a photo from: the store's own copy, which is there before the menu is published. A
   * picture from a till keeps its address. */
  const photoSrc = useCallback((url: string) => { const hash = menuImageHash(url); return hash ? `${base}/menu/images/${hash}.jpg` : url; }, [base]);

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

  return { draft, soldOut, pending, edit, importCsv, uploadImage, photoSrc, publish, discard, markSoldOut };
}
