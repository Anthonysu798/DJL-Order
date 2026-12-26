// "Cancel order" with a confirm step (07 UX-007). Shown only while the server says `can_cancel` (before the
// restaurant accepts, ADR-007). The idempotency key is fixed for one open dialog, so a double tap or a retry after
// a timeout replays the first request instead of sending a second cancel.
"use client";
import { useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon } from "@maple/ui";
import { useId, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { KitDialog } from "../shop-kit/index.ts";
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
  const group = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason>("CHANGED_MIND");
  const [idem, setIdem] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);

  const show = () => { setIdem(crypto.randomUUID()); setFailure(null); setOpen(true); };
  const submit = async () => {
    if (busy) return;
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
      <button type="button" className="hrow bad" onClick={show}>{t("track.actions.cancel")}<Icon icon={ArrowRight01Icon} className="i s" /></button>
      <KitDialog confirm open={open} onOpenChange={setOpen} title={t("track.cancel.title")} description={t("track.cancel.body", { store: storeName })} closeLabel={t("common.actions.close")} busy={busy}
        footer={<>
          <button type="button" className="btn w press" disabled={busy} onClick={() => setOpen(false)}>{t("track.cancel.keep")}</button>
          <button type="button" className="btn wb-danger press" aria-disabled={busy || undefined} onClick={() => void submit()}>{busy ? <span className="wb-spin" aria-hidden /> : null}{t("track.cancel.confirm")}</button>
        </>}>
        <fieldset className="trk-why" disabled={busy}>
          <legend>{t("track.cancel.reasonLabel")}</legend>
          {CANCEL_REASONS.map((r) => (
            <label key={r} className={r === reason ? "opt on" : "opt"}>
              <input type="radio" className="cx-sr" name={group} value={r} checked={r === reason} onChange={() => setReason(r)} />
              <span className="mk" aria-hidden />
              {t(`track.cancel.reason.${r}`)}
            </label>
          ))}
        </fieldset>
        {failure ? <p role="alert" className="err">{t(failure === "offline" ? "track.cancel.offline" : "track.cancel.failed")}</p> : null}
      </KitDialog>
    </>
  );
}
