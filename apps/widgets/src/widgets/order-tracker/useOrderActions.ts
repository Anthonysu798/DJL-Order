// "Refresh" → get_order_status and "Cancel" → cancel_order { ...order_ref, reason: CHANGED_MIND }, both via the host.
// While the order is under way and the card is on screen, it also reads the status once a minute; the first refusal
// (a host that asks each time, a signed-out user) ends that, and the button stays.
// When a cancel result arrives without the refreshed order, the order shown stays as it was.
import { useCallback, useEffect, useState } from "react";
import { newIdempotencyKey, type HostBridge, type ToolOutcome, type WidgetError } from "../../host/index.ts";
import { readOrderOutcome, type OrderView } from "./orderState.ts";

export type OrderBusy = "refresh" | "cancel" | null;

const EVERY_MS = 60_000;
/** Two hours: longer than any order takes, and the end of a card nobody closed. */
const MOST_READS = 120;
const OVER = new Set(["DELIVERED", "COMPLETED", "CANCELED", "REFUNDED"]);

export function useOrderActions(bridge: HostBridge, initial: ToolOutcome) {
  const [view, setView] = useState<OrderView>(() => readOrderOutcome(initial));
  const [busy, setBusy] = useState<OrderBusy>(null);
  const [error, setError] = useState<WidgetError | null>(null);

  const apply = useCallback((res: ToolOutcome) => {
    if (!res.ok) {
      setError(res.error ?? { code: "UNEXPECTED_RESULT", message: "" });
      return;
    }
    setError(null);
    setView((prev) => {
      const next = readOrderOutcome(res, prev.ref);
      return { order: next.order ?? prev.order, ref: next.ref, cancel: next.cancel ?? (next.order ? null : prev.cancel) };
    });
  }, []);

  const run = useCallback(async (kind: Exclude<OrderBusy, null>, call: () => Promise<ToolOutcome>) => {
    setBusy(kind);
    apply(await call());
    setBusy(null);
  }, [apply]);

  const refresh = useCallback(() => {
    if (view.ref) void run("refresh", () => bridge.callTool("get_order_status", { ...view.ref }));
  }, [bridge, run, view.ref]);

  const cancel = useCallback(() => {
    if (view.ref) {
      void run("cancel", () => bridge.callTool("cancel_order", { ...view.ref, reason: "CHANGED_MIND", idempotency_key: newIdempotencyKey("co") }));
    }
  }, [bridge, run, view.ref]);

  const [reads, setReads] = useState(0);
  const { ref } = view;
  const watching = ref !== null && reads < MOST_READS && busy === null && view.order !== null && !OVER.has(view.order.stage) && !view.order.link_expired;
  useEffect(() => {
    if (!watching || !ref) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      if (document.visibilityState === "hidden") return setReads((n) => n + 1);
      void bridge.callTool("get_order_status", { ...ref }).then((res) => {
        if (!live) return;
        if (res.ok) apply(res);
        setReads((n) => (res.ok ? n + 1 : MOST_READS));
      });
    }, EVERY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [apply, bridge, reads, ref, watching]);

  return { view, busy, error, refresh, cancel };
}
