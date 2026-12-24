// 05 §6.1: no courier could be found. The customer decides now: collect it, or cancel for a full refund. Either choice is
// final, so it is confirmed once; the key is fixed for one open dialog, so a retried tap never sends a second choice.
"use client";
import type { NoCourierChoice } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ConfirmDialog, Section } from "@maple/ui";
import { useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { PART } from "../plain-page/index.ts";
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
    <Section className={PART} title={t("track.noCourier.choose")} description={t("track.noCourier.lead", { store: storeName })}>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" shape="key" onClick={() => ask("PICKUP")}>{t("track.noCourier.pickup")}</Button>
        <Button shape="key" onClick={() => ask("CANCEL")}>{t("track.noCourier.cancel")}</Button>
      </div>
      <ConfirmDialog open={open} onOpenChange={setOpen} title={t(`track.noCourier.confirm.${choice}.title`)} body={t(`track.noCourier.confirm.${choice}.body`, { store: storeName })}
        keepLabel={t("track.noCourier.back")} actionLabel={t(`track.noCourier.confirm.${choice}.yes`)} action={choice === "PICKUP" ? "primary" : "danger"} busy={busy} onAction={() => void send()}>
        {failure ? <p role="alert" className="m-fault">{t(`track.noCourier.${failure}`)}</p> : null}
      </ConfirmDialog>
    </Section>
  );
}
