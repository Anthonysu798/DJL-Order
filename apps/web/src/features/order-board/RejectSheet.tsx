// Reject with a reason (specs/08 §4.3, MRC-005). "Other" needs a short reason for the customer. The confirm button
// repeats the action and the order code ("Reject order K7P-2QX"), never "OK" (08 §11).
"use client";
import type { BoardOrder } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, ChoiceChips, Field, Sheet } from "@maple/ui";
import { useState } from "react";
import { REJECT_REASONS, type RejectReason } from "./boardApi.ts";

export interface RejectSheetProps {
  readonly order: BoardOrder;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (reason: RejectReason, detail?: string) => void;
}

const DETAIL_MAX = 200;

export function RejectSheet({ order, busy, onClose, onConfirm }: RejectSheetProps) {
  const t = useT();
  const [reason, setReason] = useState<RejectReason | null>(null);
  const [detail, setDetail] = useState("");
  const trimmed = detail.trim();
  const ready = reason !== null && (reason !== "OTHER" || trimmed.length > 0);
  const choices = REJECT_REASONS.map((r) => ({ value: r, label: t(`board.reject.reasons.${r}`) }));
  return (
    <Sheet busy={busy} open tone="danger" onOpenChange={(o) => !o && onClose()} title={t("board.reject.title", { code: order.short_code })}
      description={t("board.reject.notCharged")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.actions.cancel")}</Button>
        <Button variant="danger" size="lg" busy={busy} disabled={!ready}
          onClick={() => reason && onConfirm(reason, trimmed ? trimmed : undefined)}>
          {t("board.reject.confirm", { code: order.short_code })}
        </Button>
      </>}>
      <div className="flex flex-col gap-5">
        <ChoiceChips label={t("board.reject.reasonLabel")} layout="list" choices={choices} value={reason} onChange={setReason} />
        {reason === "OTHER" ? (
          <Field label={t("board.reject.detail")} hint={t("board.reject.detailHint")} value={detail} maxLength={DETAIL_MAX}
            onChange={(e) => setDetail(e.currentTarget.value)} autoComplete="off" />
        ) : null}
      </div>
    </Sheet>
  );
}
