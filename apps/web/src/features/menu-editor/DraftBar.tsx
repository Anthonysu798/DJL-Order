// Draft status strip: how many unpublished changes, blocking-error count, and the publish/discard actions (08 §6).
"use client";
import type { DraftResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Button, cn, Icon, StatusChip } from "@maple/ui";

interface Props {
  readonly draft: DraftResponse;
  readonly pending: boolean;
  readonly onPublish: () => void;
  readonly onDiscard: () => void;
}

export function DraftBar({ draft, pending, onPublish, onDiscard }: Props) {
  const t = useT();
  const dirty = draft.changes_count > 0;
  const errors = draft.validation.errors.length;
  return (
    <div className={cn("m-card flex flex-col gap-3 px-4 py-3 transition-[background-color] duration-300 sm:flex-row sm:items-center sm:justify-between sm:px-5", dirty && "bg-accent-wash")} role="status" aria-live="polite">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <StatusChip tone={dirty ? "accent" : "neutral"}>{dirty ? t("menu.draftChanges", { count: draft.changes_count }) : t("menu.noChanges")}</StatusChip>
        {draft.base_version_id ? <span className="text-sm text-ink-subtle">{t("menu.live", { version: Math.max(1, draft.version_no - 1) })}</span> : null}
        {dirty && errors > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-danger"><Icon icon={AlertIcon} size={16} />{t("menu.publish.blocked")} · {errors}</span>
        ) : null}
        {draft.review_status === "ADMIN_REVIEW" ? <span className="text-sm text-ink-muted">{t("menu.inReview")}</span> : null}
      </div>
      <div className="flex shrink-0 flex-row-reverse items-center justify-end gap-2 sm:flex-row">
        {dirty ? <Button variant="ghost" size="sm" disabled={pending} onClick={onDiscard}>{t("menu.actions.discard")}</Button> : null}
        <Button variant="primary" size="sm" disabled={!dirty || pending} onClick={onPublish}>{t("menu.actions.publish")}</Button>
      </div>
    </div>
  );
}
