// report_order_issue (specs/06 §5.14) and the web "Get help" form (07 UX-009). Opens a support case on the caller's own
// order and queues the staff item for it (09 §4). Refunds are decided by a person or the refund rules (04 §7), never
// from these words alone. ALLERGY_REACTION is always URGENT.
import { AppError } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { MINUTE_MS } from "@maple/domain";
import { customerDbContext, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { visibleOrder, type OrderLookup } from "./orderStatus.ts";

export type IssueCategory = "MISSING_ITEM" | "WRONG_ITEM" | "QUALITY" | "LATE" | "NOT_DELIVERED" | "ALLERGY_REACTION" | "OTHER";
export type IssuePriority = "NORMAL" | "HIGH" | "URGENT";

const DB_CATEGORY: Record<IssueCategory, string> = {
  MISSING_ITEM: "MISSING_ITEM", WRONG_ITEM: "WRONG_ITEM", QUALITY: "QUALITY", LATE: "LATE",
  NOT_DELIVERED: "NOT_DELIVERED", ALLERGY_REACTION: "ALLERGY", OTHER: "OTHER",
};
/** Per order: enough to add something forgotten, not enough to flood the staff queue. */
export const ISSUE_LIMIT: SharedLimit = { name: "order.issue", max: 5, windowMs: 60 * MINUTE_MS };

/** Customer text is stored for staff and rendered as text: drop control and zero-width characters, keep it bounded. */
export function cleanCustomerText(text: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = text.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, "");
  return Array.from(cleaned.trim()).slice(0, max).join("");
}

export function issuePriority(category: IssueCategory): IssuePriority {
  if (category === "ALLERGY_REACTION") return "URGENT";
  return category === "NOT_DELIVERED" || category === "WRONG_ITEM" ? "HIGH" : "NORMAL";
}

export interface IssueInput { readonly lookup: OrderLookup; readonly category: IssueCategory; readonly description: string; readonly channel: string }

export async function reportOrderIssue(deps: CommerceDeps, actor: CustomerActor, input: IssueInput): Promise<{ caseId: string; priority: IssuePriority }> {
  const description = cleanCustomerText(input.description, 1_000);
  if (description.length === 0) throw new AppError("VALIDATION_FAILED", "Describe what went wrong", { field: "description" });
  const now = deps.clock.now();
  const order = await withActor(deps.pool, customerDbContext(actor), (tx) => visibleOrder(tx, actor, input.lookup, now));
  const retry = await hitSharedLimit({ pool: deps.pool }, ISSUE_LIMIT, order.id); // after RLS proved the order
  if (retry !== null) throw new AppError("RATE_LIMITED", "You already told us about this order. We're on it.", { retry_after_s: retry });
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const caseId = uuidv7(now.getTime());
    const priority = issuePriority(input.category);
    await tx.query(
      `INSERT INTO support_cases (id, order_id, user_id, store_id, category, priority, status, channel, description, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'OPEN', $7, $8, $9)`,
      [caseId, order.id, actor.kind === "user" ? actor.userId : null, order.store_id, DB_CATEGORY[input.category], priority, input.channel, description, now]);
    await enqueueEffect(tx, { topic: "support.case", aggregateId: order.id, effectKey: `support.case:${caseId}`, payload: { case_id: caseId } });
    return { caseId, priority };
  });
}
