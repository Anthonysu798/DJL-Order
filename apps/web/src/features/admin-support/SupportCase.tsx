// One case (specs/09 §5): what the person wrote, the conversations, and beside them who it is about and what can be done.
// Contacts are masked here; the full ones stay behind the recorded reveal on the order page (09 §12).
"use client";
import type { SupportCaseAction, SupportCaseDetail } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { BackIcon, Banner, Button, Icon, PageBody, Panel } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ConfirmSheet, sayDone, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { SuggestionCard } from "../admin-suggestions/index.ts";
import { apiCall } from "../api/index.ts";
import { CaseState } from "./CaseState.tsx";
import { Conversation } from "./Conversation.tsx";

const SIDE = "flex min-w-0 flex-col gap-6 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto";
const LINK = "inline-flex min-h-11 w-fit items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink";

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 py-2 text-[15px]"><dt className="text-ink-subtle">{label}</dt><dd className="m-tnum min-w-0 text-right font-medium break-words text-ink">{children}</dd></div>;
}

/** Opens in its own tab at full size. */
function Photos({ c }: { readonly c: SupportCaseDetail }) {
  const t = useT();
  if (c.photos.length === 0) return null;
  return (
    <ul className="mt-5 flex flex-wrap gap-3">
      {c.photos.map((id, i) => {
        const src = `/v1/admin/support/cases/${c.id}/photos/${id}`;
        return (
          <li key={id}>
            <a href={src} target="_blank" rel="noreferrer" className="block size-32 overflow-hidden rounded-sm border border-line bg-sunken hover:border-line-strong focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none">
              <img src={src} alt={t("tools.support.photo", { number: i + 1 })} className="size-full object-cover" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function CustomerPanel({ c }: { readonly c: SupportCaseDetail }) {
  const t = useT();
  const unknown = t("tools.support.unknown");
  return (
    <Panel title={t("tools.support.customer")} bodyClassName="pb-3">
      {c.customer ? (
        <dl className="divide-y divide-line">
          <Row label={t("tools.support.name")}>{c.customer.first_name ?? unknown}</Row>
          <Row label={t("tools.support.email")}>{c.customer.email_masked ?? unknown}</Row>
          <Row label={t("tools.support.phone")}>{c.customer.phone_masked ?? unknown}</Row>
          <Row label={t("tools.support.orders")}>{c.customer.orders}</Row>
          <Row label={t("tools.support.refunds")}>{c.customer.refunds_90d}</Row>
        </dl>
      ) : <p className="text-sm text-ink-subtle">{t("admin.exceptions.noOrder")}</p>}
      {c.order_id ? <><p className="mt-2 text-sm text-ink-subtle">{t("tools.support.masked")}</p><Link href={`/admin/orders/${c.order_id}`} className={LINK}>{t("admin.exceptions.viewOrder")}</Link></> : null}
    </Panel>
  );
}

export function SupportCase({ initial }: { readonly initial: SupportCaseDetail }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [c, setC] = useState(initial);
  const [asking, setAsking] = useState<"close" | "reopen" | null>(null);
  const path = `/v1/admin/support/cases/${c.id}` as const;
  const changed = (next: SupportCaseDetail) => { setC(next); router.refresh(); }; // the rail badge
  const action = useAdminAction(() => { void apiCall<SupportCaseDetail>("GET", path).then(setC, () => undefined); });
  const act = async (a: SupportCaseAction) => changed(await apiCall<SupportCaseDetail>("POST", `${path}/actions`, a));
  const take = async () => { if (await action.run(() => act({ action: "take", expected_version: c.version }))) sayDone(t("tools.support.did.take")); };
  const done = c.status === "RESOLVED" || c.status === "CLOSED";
  return (
    <>
      <AdminHeader title={t(`tools.support.category.${c.category}`)} subtitle={c.short_code || c.store_name ? <>{c.short_code ? <span className="m-code">{c.short_code}</span> : null}{c.short_code && c.store_name ? " · " : null}{c.store_name}</> : undefined} />
      <PageBody>
        <Link href="/admin/support" className="-mt-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-[15px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"><Icon icon={BackIcon} size={16} />{t("tools.support.back")}</Link>
        {action.error && !asking ? <Banner tone="danger">{action.error}</Banner> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex min-w-0 flex-col gap-6">
            <Panel title={t("tools.support.reported")} description={t("tools.support.opened", { time: formatScheduled(c.created_at, locale, ADMIN_TIME_ZONE) })}>
              <p className={c.description ? "max-w-[70ch] text-[17px] leading-relaxed break-words whitespace-pre-wrap text-ink" : "text-sm text-ink-subtle"}>{c.description ?? t("tools.support.noWords")}</p>
              <Photos c={c} />
            </Panel>
            {done ? null : <SuggestionCard from={`/v1/admin/support/cases/${c.id}/suggestion`} version={c.version} />}
            <Conversation c={c} onChanged={changed} />
          </div>
          <div className={SIDE}>
            <Panel title={t("tools.support.standing")} actions={<CaseState c={c} />}>
              <div className="flex flex-col items-start gap-4">
                <p className="text-[15px] text-ink-muted">{t(c.assigned_to_me ? "admin.exceptions.mine" : c.assigned ? "admin.exceptions.taken" : "admin.exceptions.free")}</p>
                <div className="flex flex-wrap gap-2">
                  {done || c.assigned_to_me ? null : <Button variant="primary" busy={action.busy && !asking} onClick={() => void take()}>{t("tools.support.take")}</Button>}
                  <Button onClick={() => setAsking(done ? "reopen" : "close")}>{t(done ? "tools.support.reopen" : "tools.support.close")}</Button>
                </div>
              </div>
            </Panel>
            <CustomerPanel c={c} />
          </div>
        </div>
      </PageBody>
      {asking ? (
        <ConfirmSheet title={t(`tools.support.${asking}Title`)} effect={t(`tools.support.${asking}Effect`)} confirm={t(`tools.support.${asking}`)} ask="reason" max={500} done={t(`tools.support.did.${asking}`)} action={action} onClose={() => setAsking(null)}
          onConfirm={(reason) => act({ action: asking, expected_version: c.version, reason })} />
      ) : null}
    </>
  );
}
