// Support's messages to the restaurant about one order (09 §5). Read only: the restaurant answers by email or phone. The
// words are fetched when opened; the card carries only the count.
"use client";
import type { BoardOrder, StoreOrderMessages } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, ChatIcon, Sheet, Skeleton } from "@maple/ui";
import { useState } from "react";
import { fetchMessages } from "./boardApi.ts";

type State = StoreOrderMessages["messages"] | "loading" | "failed";

export function MapleMessages({ order, timeZone }: { readonly order: BoardOrder; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>("loading");
  if (order.messages === 0) return null;
  const load = () => { setState("loading"); fetchMessages(order.order_id).then((r) => setState(r.messages), () => setState("failed")); };
  return (
    <>
      <Button size="sm" icon={ChatIcon} className="w-fit" onClick={() => { setOpen(true); load(); }}>{t("board.messages.count", { count: order.messages })}<span className="sr-only"> {order.short_code}</span></Button>
      <Sheet open={open} onOpenChange={setOpen} title={t("board.messages.title")} description={t("board.messages.lead", { code: order.short_code })} closeLabel={t("common.actions.close")}>
        {state === "loading" ? <Skeleton className="h-24 w-full" /> : state === "failed" ? (
          <Banner tone="danger" action={<Button size="sm" onClick={load}>{t("common.actions.retry")}</Button>}>{t("board.messages.failed")}</Banner>
        ) : (
          <ol className="divide-y divide-line">
            {state.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-4 first:pt-0">
                <p className="text-base break-words whitespace-pre-wrap text-ink">{m.body}</p>
                <time dateTime={m.sent_at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(m.sent_at, locale, timeZone)}</time>
              </li>
            ))}
          </ol>
        )}
      </Sheet>
    </>
  );
}
