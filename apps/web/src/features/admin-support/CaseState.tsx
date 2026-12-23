// Where a case stands, in one chip: who has to act next.
"use client";
import type { SupportCaseRow } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { StatusChip } from "@maple/ui";

export function CaseState({ c }: { readonly c: Pick<SupportCaseRow, "status" | "needs_reply" | "priority"> }) {
  const t = useT();
  if (c.status === "RESOLVED" || c.status === "CLOSED") return <StatusChip tone="success">{t("tools.support.status.RESOLVED")}</StatusChip>;
  if (c.priority === "URGENT") return <StatusChip tone="danger">{t("tools.support.urgent")}</StatusChip>;
  if (c.needs_reply) return <StatusChip tone="warning">{t("tools.support.needsReply")}</StatusChip>;
  return <StatusChip>{t(`tools.support.status.${c.status}`)}</StatusChip>;
}
