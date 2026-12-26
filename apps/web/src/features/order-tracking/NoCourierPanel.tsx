// 05 §6.1: no courier could be found. The customer decides now: collect it, or cancel for a full refund. Either choice is
// final, so it is confirmed once; the key is fixed for one open dialog, so a retried tap never sends a second choice.
"use client";
import type { NoCourierChoice } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { KitDialog } from "../shop-kit/index.ts";
import { trackingApi } from "./trackingApi.ts";

export interface NoCourierPanelProps {
  readonly orderId: string;
  readonly token: string | null;
  readonly storeName: string;
  /** Null when the order changed meanwhile: only the page needs refreshing. */
  readonly onDone: (choice: NoCourierChoice | null) => void;
  readonly onGone: () => void;
}

export function NoCourierPanel({ orderId, token, storeName, onDone, onGone }: NoCourierPanelProps) {
  const t = useT();
  const [choice, setChoice] = useState<NoCourierChoice>("PICKUP");
  const [open, setOpen] = useState(false);
  const [idem, setIdem] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<"failed" | "offline" | null>(null);

  const ask = (next: NoCourierChoice) => { setChoice(next); setIdem(crypto.randomUUID()); setFailure(null); setOpen(true); };
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await trackingApi.withoutCourier(orderId, token, choice, idem);
      setOpen(false);
      onDone(choice);
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 404) { setOpen(false); onGone(); return; }
      if (err instanceof ApiFailure && err.code === "INVALID_TRANSITION") { setOpen(false); onDone(null); return; }
      setFailure(err instanceof ApiFailure && err.code === "OFFLINE" ? "offline" : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="track-no-courier" className="wb-card wb-pad trk-sec trk-nc">
      <h2 id="track-no-courier">{t("track.noCourier.choose")}</h2>
      <p className="m">{t("track.noCourier.lead", { store: storeName })}</p>
      <div className="wb-act">
        <button type="button" className="btn k d press" onClick={() => ask("PICKUP")}>{t("track.noCourier.pickup")}</button>
        <button type="button" className="btn w d press" onClick={() => ask("CANCEL")}>{t("track.noCourier.cancel")}</button>
      </div>
      <KitDialog confirm open={open} onOpenChange={setOpen} title={t(`track.noCourier.confirm.${choice}.title`)} description={t(`track.noCourier.confirm.${choice}.body`, { store: storeName })}
        closeLabel={t("common.actions.close")} busy={busy}
        footer={<>
          <button type="button" className="btn w press" disabled={busy} onClick={() => setOpen(false)}>{t("track.noCourier.back")}</button>
          <button type="button" className={choice === "PICKUP" ? "btn k press" : "btn wb-danger press"} aria-disabled={busy || undefined} onClick={() => void send()}>
            {busy ? <span className="wb-spin" aria-hidden /> : null}{t(`track.noCourier.confirm.${choice}.yes`)}
          </button>
        </>}>
        {failure ? <p role="alert" className="err">{t(`track.noCourier.${failure}`)}</p> : null}
      </KitDialog>
    </section>
  );
}
