// One order goes to one restaurant. Adding from a second one asks first, and says what would be lost.
"use client";
import { useT } from "@maple/i18n";
import { Button, Sheet } from "@maple/ui";

export function ReplaceCart({ current, onKeep, onReplace }: { readonly current: string; readonly onKeep: () => void; readonly onReplace: () => void }) {
  const t = useT();
  return (
    <Sheet open side="center" onOpenChange={(open) => { if (!open) onKeep(); }} title={t("shop.item.replaceTitle")} closeLabel={t("shop.item.close")}
      footer={<div className="flex w-full flex-wrap justify-end gap-2"><Button onClick={onKeep}>{t("shop.item.replaceNo")}</Button><Button variant="primary" onClick={onReplace}>{t("shop.item.replaceYes")}</Button></div>}>
      <p className="text-[15px] text-ink-muted">{t("shop.item.replaceBody", { current })}</p>
    </Sheet>
  );
}
