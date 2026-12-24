// Verify the customer's pickup code (specs/08 §4.5, MRC-011). Managers and owners can also hand over without the
// code, with a reason that is logged; staff don't see that path (the API refuses it with ROLE_NOT_ALLOWED anyway).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Field, Sheet } from "@maple/ui";
import { useEffect, useReducer, useState } from "react";
import { outcomeOf } from "./actionOutcome.ts";
import { verifyPickup } from "./boardApi.ts";
import { Keypad } from "./Keypad.tsx";
import { KEYPAD_START, keypadReducer } from "./pickupKeypad.ts";

export interface PickupDialogProps {
  readonly order: BoardOrder;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly canOverride: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onVerified: () => void;
  readonly onOverride: (reason: string) => void;
}

const REASON_MIN = 3;
const REASON_MAX = 200;

function Override({ code, busy, onConfirm }: { readonly code: string; readonly busy: boolean; readonly onConfirm: (reason: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  if (!open) return <Button variant="ghost" className="w-full" onClick={() => setOpen(true)}>{t("board.actions.handover")}</Button>;
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <p className="font-display text-[17px] font-medium text-ink">{t("board.handover.title", { code })}</p>
      <p className="text-sm text-ink-subtle">{t("board.handover.hint")}</p>
      <Field label={t("board.handover.reason")} hint={t("board.handover.reasonHint")} value={reason} maxLength={REASON_MAX} autoComplete="off"
        onChange={(e) => setReason(e.currentTarget.value)} />
      <Button variant="danger" size="lg" busy={busy} disabled={trimmed.length < REASON_MIN} onClick={() => onConfirm(trimmed)}>
        {t("board.handover.confirm", { code })}
      </Button>
    </div>
  );
}

export function PickupDialog({ order, nowMs, timeZone, canOverride, busy, onClose, onVerified, onOverride }: PickupDialogProps) {
  const t = useT();
  const [state, dispatch] = useReducer(keypadReducer, KEYPAD_START);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    if (state.phase !== "checking") return;
    let live = true;
    verifyPickup(order.order_id, state.digits, crypto.randomUUID()).then(
      (result) => { if (!live) return; dispatch({ type: "result", result }); if (result.result === "VERIFIED") onVerified(); },
      (e: unknown) => { if (!live) return; setStopped(outcomeOf(e).kind === "stopped"); dispatch({ type: "failed" }); },
    );
    return () => { live = false; };
  }, [state.phase, state.digits, order.order_id, onVerified]);

  const done = state.phase === "verified";
  return (
    <Sheet busy={busy || state.phase === "checking"} open side="center" tone={done ? "success" : "plain"} onOpenChange={(o) => !o && onClose()} title={t("board.pickup.title", { code: order.short_code })} closeLabel={t("common.actions.close")}
      footer={done ? <Button variant="primary" size="lg" onClick={onClose}>{t("common.actions.close")}</Button> : undefined}>
      <div className="flex flex-col gap-5">
        {stopped ? <Banner tone="danger">{t("safety.stop.holdBack")}</Banner> : null}
        <Keypad state={state} nowMs={nowMs} timeZone={timeZone} code={order.short_code} onEvent={dispatch} />
        {canOverride && !done ? <Override code={order.short_code} busy={busy} onConfirm={onOverride} /> : null}
      </div>
    </Sheet>
  );
}
