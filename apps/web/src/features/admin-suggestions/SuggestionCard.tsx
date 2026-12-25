// The assistant's suggestion for one exception (specs/09 §9), shown where a person decides: on the exception sheet
// and on a support case. It is help, not state: while it loads, when there is none and when it cannot be read, nothing
// is shown and the item works as before. The words are a model's: rendered as plain text, never as markup or a link.
"use client";
import type { AssistantSuggestion, SuggestionRead } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button } from "@maple/ui";
import { useEffect, useState } from "react";
import { sayDone, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

export interface SuggestionCardProps {
  /** Where the suggestion is read from: the exception's or the support case's own address. */
  readonly from: `/v1/admin/exceptions/${string}/suggestion` | `/v1/admin/support/cases/${string}/suggestion`;
  /** Read again when this changes (the item's version). */
  readonly version: number;
  /** Opens the step the suggestion names, for the person to give their reason. Left out: no Apply here. */
  readonly onApply?: (suggestion: AssistantSuggestion & { readonly apply: NonNullable<AssistantSuggestion["apply"]> }) => void;
}

export function SuggestionCard({ from, version, onApply }: SuggestionCardProps) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction();
  const [s, setS] = useState<AssistantSuggestion | null>(null);

  useEffect(() => {
    let current = true;
    apiCall<SuggestionRead>("GET", from).then((r) => { if (current) setS(r.suggestion); }, () => { if (current) setS(null); });
    return () => { current = false; };
  }, [from, version]);

  if (!s) return null;
  const { apply } = s;
  const dismiss = () => action.run(async () => {
    await apiCall<SuggestionRead>("POST", `/v1/admin/assistant/suggestions/${s.id}/dismiss`);
    setS(null);
    sayDone(t("assistantOps.suggestion.dismissed"));
  });
  return (
    <section aria-labelledby={`suggestion-${s.id}`} className="flex flex-col gap-3 rounded-sm border border-line bg-sunken p-4">
      <div>
        <h3 id={`suggestion-${s.id}`} className="text-sm font-medium text-ink">{t("assistantOps.suggestion.title")}</h3>
        <p className="mt-0.5 text-sm text-ink-subtle">{t("assistantOps.suggestion.written", { time: formatScheduled(s.created_at, locale, ADMIN_TIME_ZONE) })}</p>
      </div>
      {action.error ? <Banner tone="danger">{action.error}</Banner> : null}
      <p className="max-w-[70ch] text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{s.text}</p>
      {s.stale ? <p className="text-sm text-ink-muted">{t("assistantOps.suggestion.stale")}</p> : null}
      {s.applied ? <p className="text-sm text-ink-muted">{t("assistantOps.suggestion.applied")}</p> : null}
      <p className="text-sm text-ink-subtle">{t("assistantOps.suggestion.note")}</p>
      {s.may_act ? (
        <div className="flex flex-wrap items-center gap-2">
          {apply && onApply ? <Button variant="primary" disabled={action.busy} aria-describedby={`suggestion-apply-${s.id}`} onClick={() => onApply({ ...s, apply })}>{t("assistantOps.suggestion.apply")}</Button> : null}
          <Button busy={action.busy} onClick={() => void dismiss()}>{t("assistantOps.suggestion.dismiss")}</Button>
          {apply && onApply ? <p id={`suggestion-apply-${s.id}`} className="basis-full text-sm text-ink-subtle">{t("assistantOps.suggestion.applyHint")}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
