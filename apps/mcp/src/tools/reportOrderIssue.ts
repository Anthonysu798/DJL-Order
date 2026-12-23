// report_order_issue (specs/06 §5.14). Linked users only. The description is customer text: cleaned and stored as
// data, never shown back as instructions. Allergy reports page support (URGENT).
import { ReportIssueInput, ReportIssueOutput } from "@maple/contracts";
import { reportOrderIssue as coreReport } from "@maple/core";
import { getTranslator } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { linkedUser } from "./actors.ts";
import { defineTool } from "./defineTool.ts";
import { enforce } from "./limits.ts";
import { userLocale } from "./userLocale.ts";

export const reportOrderIssue = defineTool({
  name: "report_order_issue",
  title: "Report a problem",
  description:
    "Use this when a connected user says something went wrong with an order: missing or wrong items, quality, lateness, " +
    "or an allergic reaction. Pass order_id, a category and the user's own description. For an allergic reaction, " +
    "also tell the user to seek medical help.",
  input: ReportIssueInput,
  output: ReportIssueOutput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  access: "orders:write",
  handler: async (input, ctx) => {
    const user = await linkedUser(ctx);
    await enforce(ctx, LIMITS.orderWrites, `user:${user.userId}`); // per actor (review L1)
    const res = await coreReport(ctx.services.commerce, { kind: "user", userId: user.userId }, {
      lookup: { orderId: input.order_id }, category: input.category, description: input.description, channel: ctx.request.channel,
    });
    const t = getTranslator(userLocale(ctx));
    const next = input.category === "ALLERGY_REACTION" ? t("agent.issue.allergy") : t("agent.issue.next", { ref: res.caseId.slice(-8) });
    return { ok: true, data: { case_id: res.caseId, priority: res.priority, next_steps: next }, text: next };
  },
});
