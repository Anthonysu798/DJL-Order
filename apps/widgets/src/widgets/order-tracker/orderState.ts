// Order tracker state from get_order_status / cancel_order results. cancel_order's structuredContent is the cancel
// outcome; the refreshed order rides in _meta["maple/order"], and the ids for re-calls in _meta["maple/order_ref"].
import type { ToolOutcome } from "../../host/index.ts";
import { isCancelResult, isOrderStatus, readOrderRef, type CancelResult, type OrderRef, type OrderStatus } from "../../payloads/index.ts";

export interface OrderView {
  readonly order: OrderStatus | null;
  readonly ref: OrderRef | null;
  readonly cancel: CancelResult["result"] | null;
}

export function readOrderOutcome(outcome: ToolOutcome, previousRef: OrderRef | null = null): OrderView {
  const metaRef = readOrderRef(outcome.meta["maple/order_ref"]);
  if (isCancelResult(outcome.data)) {
    const order = outcome.meta["maple/order"];
    const current = isOrderStatus(order) ? order : null;
    return { order: current, ref: metaRef ?? previousRef ?? readOrderRef(current), cancel: outcome.data.result };
  }
  if (isOrderStatus(outcome.data)) {
    return { order: outcome.data, ref: metaRef ?? previousRef ?? readOrderRef(outcome.data), cancel: null };
  }
  return { order: null, ref: metaRef ?? previousRef, cancel: null };
}
