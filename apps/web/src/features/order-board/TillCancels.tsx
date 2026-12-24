// "Cancel it in your POS too" (02 §10.9): an order that is off, but still at the till. Its card has left the lanes, so it says
// so on top of the board until somebody taps Done.
"use client";
import type { TillCancel } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, toast } from "@maple/ui";
import { useState } from "react";
import { markCanceledAtTill } from "./boardApi.ts";

export function TillCancels({ orders, storeName, onDone }: { readonly orders: readonly TillCancel[]; readonly storeName?: ((storeId: string) => string | undefined) | undefined; readonly onDone: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const done = async (id: string) => {
    setBusy(id);
    try { await markCanceledAtTill(id); onDone(); } catch { toast({ tone: "danger", title: t("board.cancelAtTill.failed") }); } finally { setBusy(null); }
  };
  if (orders.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-2">
      {orders.map((o) => {
        const store = storeName?.(o.store_id);
        return (
          <Banner key={o.order_id} tone="danger" action={<Button size="sm" busy={busy === o.order_id} onClick={() => void done(o.order_id)}>{t("board.cancelAtTill.done")}</Button>}>
            {store ? `${store}: ` : ""}{t("board.cancelAtTill.body", { code: o.short_code })}
          </Banner>
        );
      })}
    </div>
  );
}
