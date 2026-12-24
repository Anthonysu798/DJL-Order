// Licence and insurance (specs/05 §5, 09 §2, EC-245): what we have, until when, and sending a new one. Used in Settings and
// in the last onboarding step, which is itself a form, so there is no form element here.
"use client";
import type { PermitKind, PermitSlot, StorePermits } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Skeleton, StatusChip, toast } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { PermitSheet } from "./PermitSheet.tsx";

interface Props { readonly storeId: string; readonly isOwner: boolean }

/** A calendar day, the same in every time zone. */
const dayOf = (date: string) => new Date(`${date}T12:00:00Z`);

function Slot({ kind, slot, isOwner, onSend }: { readonly kind: PermitKind; readonly slot: PermitSlot; readonly isOwner: boolean; readonly onSend: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { current, waiting, refused } = slot;
  const date = current ? formatDay(dayOf(current.expires_on), locale, "UTC", true) : "";
  const send = current ? "safety.permit.renew" : "safety.permit.send";
  const good = current !== null && !current.ended;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 py-4">
      <div className="flex min-w-0 flex-1 basis-64 flex-col items-start gap-1.5">
        <h4 className="text-[15px] font-medium text-ink">{t(`safety.permit.kind.${kind}`)}</h4>
        <div className="flex flex-wrap gap-2">
          {current ? <StatusChip tone={good ? "success" : "danger"}>{t(good ? "safety.permit.until" : "safety.permit.ended", { date })}</StatusChip> : null}
          {waiting ? <StatusChip tone="warning">{t(current ? "safety.permit.newer" : "safety.permit.waiting")}</StatusChip> : null}
          {!current && !waiting ? <StatusChip tone="danger">{t("safety.permit.missing")}</StatusChip> : null}
        </div>
        {refused ? <p className="text-sm break-words whitespace-pre-line text-danger">{refused.note?.trim() ? t("safety.permit.refused", { note: refused.note }) : t("safety.permit.refusedPlain")}</p> : null}
        <p className="text-sm text-ink-muted">{t(`safety.permit.why.${kind}`)}</p>
      </div>
      {isOwner && !waiting ? <Button size="sm" onClick={onSend} aria-label={`${t(send)}: ${t(`safety.permit.kind.${kind}`)}`}>{t(send)}</Button> : null}
    </li>
  );
}

export function PermitsPanel({ storeId, isOwner }: Props) {
  const t = useT();
  const path = `/v1/merchant/stores/${storeId}/permits` as const;
  const [state, setState] = useState<StorePermits | "loading" | "error">("loading");
  const [open, setOpen] = useState<PermitKind | null>(null);
  const load = useCallback(() => apiCall<StorePermits>("GET", path).then(setState, () => setState("error")), [path]);
  useEffect(() => {
    let current = true;
    apiCall<StorePermits>("GET", path).then((p) => { if (current) setState(p); }, () => { if (current) setState("error"); });
    return () => { current = false; };
  }, [path]);
  if (state === "loading") return <Skeleton className="h-28 w-full" />;
  if (state === "error") return <Banner tone="danger" action={<Button size="sm" onClick={() => { setState("loading"); void load(); }}>{t("common.actions.retry")}</Button>}>{t("safety.permit.loadFailed")}</Banner>;
  const kinds: PermitKind[] = state.needs_insurance || state.DRIVER_INSURANCE.current ? ["FOOD_PREMISES", "DRIVER_INSURANCE"] : ["FOOD_PREMISES"];
  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y divide-line border-y border-line">
        {kinds.map((k) => <Slot key={k} kind={k} slot={state[k]} isOwner={isOwner} onSend={() => setOpen(k)} />)}
      </ul>
      {isOwner ? null : <p className="text-sm text-ink-subtle">{t("safety.permit.ownerOnly")}</p>}
      {open ? <PermitSheet kind={open} path={path} onClose={() => setOpen(null)} onSent={(p) => { setState(p); setOpen(null); toast({ tone: "success", title: t("safety.permit.sent") }); }} /> : null}
    </div>
  );
}
