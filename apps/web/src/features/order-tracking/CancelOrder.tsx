// "Cancel order" with a confirm step (07 UX-007). Shown only while the server says `can_cancel` (before the
// restaurant accepts, ADR-007). The idempotency key is fixed for one open dialog, so a double tap or a retry after
// a timeout replays the first request instead of sending a second cancel.
"use client";
import { useT } from "@maple/i18n";
import { Button, ConfirmDialog, RadioRows } from "@maple/ui";
import { useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { CANCEL_REASONS, trackingApi, type CancelReason } from "./trackingApi.ts";
import type { CancelResult } from "./trackingModel.ts";

export interface CancelOrderProps {
  readonly orderId: string;
  readonly token: string | null;
  readonly storeName: string;
  readonly onResult: (result: CancelResult) => void;
  /** A 404 here means the link stopped working mid-visit: same calm invalid state as on load. */
  readonly onGone: () => void;
}

type Failure = "failed" | "offline" | null;

export function CancelOrder({ orderId, token, storeName, onResult, onGone }: CancelOrderProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason>("CHANGED_MIND");
  const [idem, setIdem] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);

  const show = () => { setIdem(crypto.randomUUID()); setFailure(null); setOpen(true); };
  const submit = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await trackingApi.cancel(orderId, token, reason, idem);
      setOpen(false);
      onResult(result);
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 404) { setOpen(false); onGone(); return; }
      setFailure(err instanceof ApiFailure && err.code === "OFFLINE" ? "offline" : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="danger" shape="key" onClick={show}>{t("track.actions.cancel")}</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title={t("track.cancel.title")} body={t("track.cancel.body", { store: storeName })}
        keepLabel={t("track.cancel.keep")} actionLabel={t("track.cancel.confirm")} busy={busy} onAction={() => void submit()}>
        <RadioRows label={t("track.cancel.reasonLabel")} value={reason} onChange={setReason} disabled={busy} rows={CANCEL_REASONS.map((r) => ({ value: r, label: t(`track.cancel.reason.${r}`) }))} />
        {failure ? <p role="alert" className="mt-3 m-fault">{t(failure === "offline" ? "track.cancel.offline" : "track.cancel.failed")}</p> : null}
      </ConfirmDialog>
    </>
  );
}
