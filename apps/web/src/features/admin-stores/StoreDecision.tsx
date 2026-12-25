// What can happen to this store next (specs/09 §2). Two different people approve; the page says whose turn it is.
"use client";
import type { AdminStoreAction, AdminStoreDetail } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { useAdminRole } from "../admin-shell/index.ts";

type Decision = Exclude<AdminStoreAction["action"], "check" | "set_joined">;
const BY_STATUS: Partial<Record<AdminStoreDetail["status"], readonly Decision[]>> = {
  READY_FOR_REVIEW: ["approve", "request_changes", "reject"], LIVE: ["pause", "suspend"], PAUSED: ["resume", "suspend"], SUSPENDED: ["reinstate"],
};
/** Two approvals without an admin. MINE adds what the page can tell: this person approved first. Any other "second person"
 * refusal is someone who belongs to the restaurant, and the shared words cover that. */
const WORDS: OwnWords = { ROLE_NOT_ALLOWED: "growthConsole.errors.ADMIN_REQUIRED" };
const MINE: OwnWords = { ...WORDS, COSIGN_REQUIRED: "admin.errors.sameReviewer" };
/** What this role may do to a store in this state; nothing for those who only look. */
export const decisionsFor = (role: string, status: AdminStoreDetail["status"]): readonly Decision[] => (role === "OPS" || role === "ADMIN" ? BY_STATUS[status] ?? [] : []);
const DANGER = new Set<Decision>(["reject", "pause", "suspend"]);
const NOTE = new Set<Decision>(["request_changes", "reject"]);
type Cause = Extract<AdminStoreAction, { action: "suspend" }>["cause"];
const CAUSES = ["FOOD_SAFETY", "OTHER"] as const satisfies readonly Cause[];

function toAction(d: Decision, version: number, text: string, cause: Cause): AdminStoreAction {
  if (d === "request_changes" || d === "reject") return { action: d, expected_version: version, note: text };
  if (d === "suspend") return { action: d, expected_version: version, reason: text, cause };
  return { action: d, expected_version: version, reason: text };
}

/** Food safety changes what the owner is told and lists the customers to call (EC-165), so nobody gets it by default. */
function CauseChoice({ value, onChange }: { readonly value: Cause | null; readonly onChange: (c: Cause) => void }) {
  const t = useT();
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 text-sm font-medium text-ink">{t("tools.store.cause")}</legend>
      {CAUSES.map((c) => (
        <label key={c} className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 text-[15px] text-ink hover:bg-sunken">
          <input type="radio" name="cause" value={c} checked={value === c} onChange={() => onChange(c)} className="size-[18px] shrink-0 accent-(--m-ink)" />{t(`tools.store.causes.${c}`)}
        </label>
      ))}
      {value === "FOOD_SAFETY" ? <p className="mt-1 text-sm text-ink-muted">{t("tools.store.foodSafety")}</p> : null}
    </fieldset>
  );
}

export function StoreDecision({ store, send, onStale }: { readonly store: AdminStoreDetail; readonly send: (a: AdminStoreAction) => Promise<void>; readonly onStale: () => void }) {
  const t = useT();
  const role = useAdminRole();
  const action = useAdminAction(onStale, store.approval?.by_me ? MINE : WORDS);
  const [open, setOpen] = useState<Decision | null>(null);
  const [cause, setCause] = useState<Cause | null>(null);
  const close = () => { setOpen(null); setCause(null); };
  const choices = decisionsFor(role, store.status);
  const waiting = store.approval ? t(store.approval.by_me ? "admin.stores.youApproved" : "admin.stores.firstDone") : t("admin.stores.twoPeople");
  if (choices.length === 0) return null;
  // A store with an open food-safety stop comes back by lifting the stop, never from here (EC-244).
  const blocked = (d: Decision) => (d === "approve" && (store.blockers.length > 0 || store.approval?.by_me === true)) || (d === "reinstate" && store.stops.length > 0);
  return (
    <Panel title={t("admin.stores.decide")} {...(store.status === "READY_FOR_REVIEW" ? { description: waiting } : store.pause_reason ? { description: t("admin.stores.pausedFor", { reason: store.pause_reason }) } : {})}>
      <div className="flex flex-wrap gap-2">
        {choices.map((d) => (
          <Button key={d} variant={DANGER.has(d) ? "danger" : d === choices[0] ? "primary" : "secondary"} disabled={blocked(d)} onClick={() => setOpen(d)}>{t(`admin.stores.action.${d}`)}</Button>
        ))}
      </div>
      {open ? (
        <ConfirmSheet title={t(`admin.stores.confirm.${open}`, { store: store.name })} effect={t(`admin.stores.effect.${open}`)} confirm={t(`admin.stores.action.${open}`)}
          danger={DANGER.has(open)} ask={NOTE.has(open) ? "note" : "reason"} max={NOTE.has(open) ? 1000 : 500} action={action} onClose={close}
          ready={open !== "suspend" || cause !== null} done={t(open !== "approve" ? `admin.stores.did.${open}` : store.approval ? "admin.stores.did.approveLive" : "admin.stores.did.approveFirst")} onConfirm={(text) => send(toAction(open, store.version, text, cause ?? "OTHER"))}>
          {open === "suspend" ? <CauseChoice value={cause} onChange={setCause} /> : null}
        </ConfirmSheet>
      ) : null}
    </Panel>
  );
}
