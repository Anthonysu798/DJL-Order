// Licence and insurance for the reviewer (specs/09 §2, EC-245): what is in force, and the one waiting for an answer.
"use client";
import type { AdminStoreDetail, PermitKind, PermitReviewBody, StorePermit } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { useAdminRole } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

type Answer = PermitReviewBody["action"];

function Facts({ p, waiting }: { readonly p: StorePermit; readonly waiting: boolean }) {
  const t = useT();
  const date = formatDay(new Date(`${p.expires_on}T12:00:00Z`), useLocale(), "UTC", true);
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="m-code text-[15px] break-all text-ink">{p.number}</p>
      <p className="text-sm break-words text-ink-subtle">{t("safety.review.issuer", { issuer: p.issuer })}</p>
      <StatusChip tone={p.ended ? "danger" : waiting ? "warning" : "success"}>{t(p.ended ? "safety.permit.ended" : "safety.permit.until", { date })}</StatusChip>
    </div>
  );
}

export function PermitReview({ store, onStore, onStale }: { readonly store: AdminStoreDetail; readonly onStore: (s: AdminStoreDetail) => void; readonly onStale: () => void }) {
  const t = useT();
  const role = useAdminRole();
  const action = useAdminAction(onStale);
  const [open, setOpen] = useState<{ readonly id: string; readonly answer: Answer } | null>(null);
  const kinds: PermitKind[] = ["FOOD_PREMISES", "DRIVER_INSURANCE"];
  const shown = kinds.filter((k) => k === "FOOD_PREMISES" || store.permits.needs_insurance || store.permits[k].current || store.permits[k].waiting);
  const mayAct = role === "OPS" || role === "ADMIN";
  return (
    <Panel title={t("safety.review.title")}>
      <ul className="-my-4 divide-y divide-line">
        {shown.map((k) => {
          const { current, waiting } = store.permits[k];
          const kind = t(`safety.permit.kind.${k}`);
          const named = (key: "safety.review.verify" | "safety.review.reject") => `${t(key)}: ${kind}`; // two kinds, the same two buttons
          return (
            <li key={k} className="flex flex-col gap-3 py-4">
              <h3 className="text-sm font-medium text-ink">{kind}</h3>
              {current ? <Facts p={current} waiting={false} /> : null}
              {waiting ? <Facts p={waiting} waiting /> : null}
              {waiting && mayAct ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" disabled={waiting.ended} aria-label={named("safety.review.verify")} aria-describedby={waiting.ended ? `ran-out-${k}` : undefined} onClick={() => setOpen({ id: waiting.id, answer: "verify" })}>{t("safety.review.verify")}</Button>
                  <Button variant="danger" aria-label={named("safety.review.reject")} onClick={() => setOpen({ id: waiting.id, answer: "reject" })}>{t("safety.review.reject")}</Button>
                  {waiting.ended ? <p id={`ran-out-${k}`} className="basis-full text-sm text-ink-muted">{t("safety.review.ranOut")}</p> : null}
                </div>
              ) : null}
              {!current && !waiting ? <p className="text-sm text-ink-subtle">{t("safety.review.none")}</p> : null}
            </li>
          );
        })}
      </ul>
      {open ? (
        <ConfirmSheet title={t(`safety.review.${open.answer}Title`)} effect={t(`safety.review.${open.answer}Effect`)} confirm={t(`safety.review.${open.answer}`)} danger={open.answer === "reject"}
          ask={open.answer === "reject" ? "note" : "reason"} max={500} done={t(open.answer === "reject" ? "safety.review.didReject" : "safety.review.didVerify")} action={action} onClose={() => setOpen(null)}
          onConfirm={async (note) => onStore(await apiCall<AdminStoreDetail>("POST", `/v1/admin/permits/${open.id}/actions`, { action: open.answer, note } satisfies PermitReviewBody))} />
      ) : null}
    </Panel>
  );
}
