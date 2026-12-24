// One order goes to one restaurant. Adding from a second one asks first, and says what would be lost.
"use client";
import { useT } from "@maple/i18n";
import { ConfirmDialog } from "@maple/ui";

export function ReplaceCart({ current, onKeep, onReplace }: { readonly current: string; readonly onKeep: () => void; readonly onReplace: () => void }) {
  const t = useT();
  return (
    <ConfirmDialog open onOpenChange={(open) => { if (!open) onKeep(); }} title={t("shop.item.replaceTitle")} body={t("shop.item.replaceBody", { current })}
      keepLabel={t("shop.item.replaceNo")} actionLabel={t("shop.item.replaceYes")} action="primary" onAction={onReplace} />
  );
}
