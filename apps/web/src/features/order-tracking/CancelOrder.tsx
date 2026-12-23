// "Cancel order" with a confirm step (07 UX-007). Shown only while the server says `can_cancel` (before the
// restaurant accepts, ADR-007). The idempotency key is fixed for one open dialog, so a double tap or a retry after
// a timeout replays the first request instead of sending a second cancel.
"use client";
import { useT } from "@maple/i18n";
import { Button, Sheet } from "@maple/ui";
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
      <Button variant="danger" onClick={show}>{t("track.actions.cancel")}</Button>
      <Sheet open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }} side="center" tone="danger" closeLabel={t("track.cancel.close")}
        title={t("track.cancel.title")} description={t("track.cancel.body", { store: storeName })}
        footer={(
          <>
            <Button onClick={() => setOpen(false)} disabled={busy}>{t("track.cancel.keep")}</Button>
            <Button variant="danger" busy={busy} onClick={() => void submit()}>{t("track.cancel.confirm")}</Button>
          </>
        )}>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-sm font-medium text-ink">{t("track.cancel.reasonLabel")}</legend>
          {CANCEL_REASONS.map((r) => (
            <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-[15px] text-ink hover:bg-sunken">
              <input type="radio" name="cancel-reason" value={r} checked={reason === r} onChange={() => setReason(r)} disabled={busy}
                className="size-[18px] accent-[var(--m-accent)]" />
              {t(`track.cancel.reason.${r}`)}
            </label>
          ))}
        </fieldset>
        {failure ? <p role="alert" className="mt-3 m-fault">{t(failure === "offline" ? "track.cancel.offline" : "track.cancel.failed")}</p> : null}
      </Sheet>
    </>
  );
}
