// "Refresh" → get_order_status and "Cancel" → cancel_order { ...order_ref, reason: CHANGED_MIND }, both via the host.
// When a cancel result arrives without the refreshed order, the order shown stays as it was.
import { useCallback, useState } from "react";
import { newIdempotencyKey, type HostBridge, type ToolOutcome, type WidgetError } from "../../host/index.ts";
import { readOrderOutcome, type OrderView } from "./orderState.ts";

export type OrderBusy = "refresh" | "cancel" | null;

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

  return { view, busy, error, refresh, cancel };
}
