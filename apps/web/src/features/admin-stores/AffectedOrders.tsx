// Every order a food-safety stop may affect (EC-165, EC-243), a page at a time. Each needs an outcome before the stop can be
// lifted. The phone number stays behind the recorded reveal on the order's own page (09 §12).
"use client";
import type { AffectedOrder, AffectedOutcome, AffectedPage } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, CodeDisplay, Skeleton, StatusChip } from "@maple/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sayDone, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const OUTCOMES = ["CONTACTED", "NO_ANSWER", "NOT_AFFECTED"] as const satisfies readonly AffectedOutcome[];
export interface Counts { readonly affected: number; readonly reviewed: number }

/** While its answer is on the way the row shows the new choice and takes no other. `aria-disabled`, not `disabled`: a disabled
 *  list loses the keyboard focus. */
function Row({ o, saving, onSet }: { readonly o: AffectedOrder; readonly saving: AffectedOutcome | null; readonly onSet: (outcome: AffectedOutcome) => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <Link href={`/admin/orders/${o.id}`} className="inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:decoration-ink"><CodeDisplay code={o.short_code} size="sm" /></Link>
      <span className="m-tnum min-w-0 flex-1 text-sm text-ink-subtle">{formatScheduled(o.placed_at, locale, ADMIN_TIME_ZONE)}</span>
      {o.reported ? <StatusChip tone="danger">{t("safety.staff.reported")}</StatusChip> : null}
      <select aria-label={t("safety.staff.outcome", { code: o.short_code })} value={saving ?? o.outcome ?? ""} aria-disabled={saving !== null} aria-busy={saving !== null}
        onChange={(e) => { const next = OUTCOMES.find((x) => x === e.target.value); if (next && saving === null) onSet(next); }}
        className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong aria-disabled:pointer-events-none aria-disabled:opacity-60">
        <option value="" disabled>{t("safety.staff.outcomes.NONE")}</option>
        {OUTCOMES.map((x) => <option key={x} value={x}>{t(`safety.staff.outcomes.${x}`)}</option>)}
      </select>
    </li>
  );
}

export function AffectedOrders({ stopId, onCounts }: { readonly stopId: string; readonly onCounts: (c: Counts) => void }) {
  const t = useT();
  const path = `/v1/admin/stops/${stopId}/orders` as const;
  const [orders, setOrders] = useState<readonly AffectedOrder[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<ReadonlyMap<string, AffectedOutcome>>(new Map());
  const action = useAdminAction();
  const load = useCallback(async (after: string | null) => {
    setFailed(false);
    try {
      const page = await apiCall<AffectedPage>("GET", `${path}${after ? `?after=${after}` : ""}`);
      setOrders((old) => (after && old ? [...old, ...page.orders] : page.orders));
      setNext(page.next);
    } catch { setFailed(true); }
  }, [path]);
  useEffect(() => { void load(null); }, [load]);
  const set = async (o: AffectedOrder, outcome: AffectedOutcome) => {
    setSaving((old) => new Map(old).set(o.id, outcome));
    const saved = await action.run(async () => {
      onCounts(await apiCall<Counts>("PUT", `${path}/${o.id}`, { outcome }));
      setOrders((old) => old?.map((x) => (x.id === o.id ? { ...x, outcome } : x)) ?? null);
    });
    if (saved) sayDone(t("safety.staff.didOutcome", { code: o.short_code }));
    setSaving((old) => { const next = new Map(old); next.delete(o.id); return next; });
  };
  return (
    <section className="flex flex-col gap-2">
      <div><h4 className="text-[15px] font-medium text-ink">{t("safety.staff.orders")}</h4><p className="text-sm text-ink-muted">{t("safety.staff.ordersHint")}</p></div>
      {action.error ? <Banner tone="danger">{action.error}</Banner> : null}
      {failed ? <Banner tone="danger" action={<Button size="sm" onClick={() => void load(orders ? next : null)}>{t("common.actions.retry")}</Button>}>{t("safety.staff.loadFailed")}</Banner> : null}
      {orders === null ? (failed ? null : <Skeleton className="h-20 w-full" />) : orders.length === 0 ? <p className="py-2 text-sm text-ink-subtle">{t("safety.staff.none")}</p> : (
        <ul className="divide-y divide-line border-y border-line">{orders.map((o) => <Row key={o.id} o={o} saving={saving.get(o.id) ?? null} onSet={(x) => void set(o, x)} />)}</ul>
      )}
      {next && !failed ? <Button className="self-start" onClick={() => void load(next)}>{t("safety.staff.more")}</Button> : null}
    </section>
  );
}
