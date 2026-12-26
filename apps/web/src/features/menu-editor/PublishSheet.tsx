// Publish dialog: blocking errors, warnings, and a per-item second confirmation for big price changes (CAT-013).
// One Idempotency-Key per opening, so a double tap or a retry after a network drop publishes once (AGENTS §5).
"use client";
import type { DraftResponse, MenuIssueWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, CheckCircleIcon, Icon, InfoIcon, Sheet } from "@maple/ui";
import { useMemo, useState } from "react";

interface Props {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly draft: DraftResponse;
  readonly pending: boolean;
  readonly onPublish: (confirmJumps: string[], idempotencyKey: string) => void;
  /** Opens the item a line is about, e.g. to add its photo. */
  readonly onOpenItem?: (stableKey: string) => void;
}

export function PublishSheet({ open, onOpenChange, draft, pending, onPublish, onOpenItem }: Props) {
  const t = useT();
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const key = useMemo(() => (open ? `publish-${crypto.randomUUID()}` : ""), [open]);
  const nameOf = (k?: string) => draft.menu.items.find((i) => i.stable_key === k)?.name ?? draft.menu.groups.find((g) => g.stable_key === k)?.name ?? "";
  const isItem = (k: string) => draft.menu.items.some((i) => i.stable_key === k);
  const { errors, warnings } = draft.validation;
  const jumps = warnings.filter((w) => w.code === "PRICE_JUMP" && w.stable_key);
  const other = warnings.filter((w) => w.code !== "PRICE_JUMP");
  const allJumpsOk = jumps.every((j) => j.stable_key && confirmed.has(j.stable_key));
  const toggle = (k: string) => setConfirmed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const list = (issues: readonly MenuIssueWire[], icon: typeof AlertIcon, tone: string) => (
    <ul className="flex flex-col gap-1.5">
      {issues.map((i, n) => (
        <li key={`${i.code}-${i.stable_key ?? n}`} className="flex items-start gap-2 text-[15px]">
          <Icon icon={icon} size={17} className={`mt-0.5 shrink-0 ${tone}`} />
          <span><span className="text-ink">{t(`menu.issue.${i.code}`)}</span>{i.stable_key ? <span className="text-ink-subtle"> · {isItem(i.stable_key) && onOpenItem
            ? <button type="button" onClick={() => onOpenItem(i.stable_key ?? "")} className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-2 hover:text-ink sm:min-h-0">{nameOf(i.stable_key)}</button>
            : nameOf(i.stable_key)}</span> : null}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <Sheet busy={pending} open={open} onOpenChange={onOpenChange} side="center" tone={errors.length > 0 ? "danger" : jumps.length === 0 ? "success" : "plain"} title={t("menu.publish.title")} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" busy={pending} disabled={errors.length > 0 || !allJumpsOk}
          onClick={() => onPublish([...confirmed], key)}>{t("menu.publish.confirm", { count: draft.changes_count })}</Button>
      </>}>
      <div className="flex flex-col gap-5">
        {errors.length === 0 && jumps.length === 0 ? (
          <p className="flex items-start gap-2 text-[15px] text-ink"><Icon icon={CheckCircleIcon} className="mt-0.5 shrink-0 text-success" />{t("menu.publish.ready")}</p>
        ) : null}
        {errors.length > 0 ? <section><h3 className="mb-2 text-sm font-semibold text-danger">{t("menu.publish.blocked")}</h3>{list(errors, AlertIcon, "text-danger")}</section> : null}
        {jumps.length > 0 ? (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">{t("menu.publish.priceJumps")}</h3>
            <ul className="flex flex-col gap-1">
              {jumps.map((j) => j.stable_key ? (
                <li key={j.stable_key}>
                  <label className="flex min-h-11 items-center gap-3 rounded-sm border border-line px-3 text-[15px] text-ink">
                    <input type="checkbox" checked={confirmed.has(j.stable_key)} onChange={() => toggle(j.stable_key ?? "")} className="size-4 accent-[var(--m-accent)]" />
                    <span className="min-w-0 flex-1 truncate">{nameOf(j.stable_key)}</span>
                    <span className="text-sm text-ink-subtle">{t("menu.publish.confirmJump")}</span>
                  </label>
                </li>
              ) : null)}
            </ul>
          </section>
        ) : null}
        {other.length > 0 ? <section><h3 className="mb-2 text-sm font-semibold text-ink-muted">{t("menu.publish.warnings")}</h3>{list(other, InfoIcon, "text-ink-subtle")}</section> : null}
        {draft.review_status === "ADMIN_REVIEW" ? <Banner tone="info">{t("menu.inReview")}</Banner> : null}
      </div>
    </Sheet>
  );
}
