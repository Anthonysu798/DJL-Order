// pay_with_saved_method (specs/06 §5.9b). The Pay button of our own card calls it; hosts don't offer it to the model. If a
// model calls it anyway it has no one-time code, and without the code nothing is paid (AT-102, EC-181).
import { AppError, PayWithSavedMethodInput, PayWithSavedMethodOutput } from "@maple/contracts";
import { confirmSavedPayment, type SavedPaymentState } from "@maple/core";
import { getTranslator } from "@maple/i18n/server";
import { LIMITS } from "../limits/index.ts";
import { linkedUser } from "./actors.ts";
import { defineTool, type ToolContext } from "./defineTool.ts";
import { ToolRefusal } from "./errors.ts";
import { enforce } from "./limits.ts";
import { chatApp } from "./savedPay.ts";
import { userLocale } from "./userLocale.ts";

/** Usually answered within seconds; after this the person is told to wait and not to pay twice. */
const SLOW_MS = 20_000;

function messageKey(s: SavedPaymentState, now: Date) {
  if (s.state === "PLACED") return "agent.savedPay.placed" as const;
  if (s.state === "PAY_ON_PAGE") return `agent.savedPay.${s.reason ?? "NOT_SENT"}` as const;
  return now.getTime() - s.startedAt.getTime() > SLOW_MS ? "agent.savedPay.waiting" as const : "agent.savedPay.sending" as const;
}

function mayOrder(ctx: ToolContext): void {
  if (ctx.caller.kind === "linked" && ctx.caller.scopes.includes("orders:write")) return;
  throw new ToolRefusal("ACCOUNT_LINK_REQUIRED", "This needs a connected DJL Order account.", "Ask the user to connect their DJL Order account, then call quote_order again.");
}

export const payWithSavedMethod = defineTool({
  name: "pay_with_saved_method",
  title: "Pay with the saved card",
  description:
    "Use this only from the Pay button on the DJL Order card, never as the assistant. It needs the one-time code of that button; " +
    "without it the answer is CONFIRMATION_REQUIRED and nothing is paid. To let the user pay, call quote_order and let " +
    "them tap Pay on the card, or call create_checkout_link.",
  input: PayWithSavedMethodInput,
  output: PayWithSavedMethodOutput,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  access: "payments:use_saved",
  visibility: ["app"],
  handler: async (input, ctx) => {
    mayOrder(ctx);
    const user = await linkedUser(ctx);
    await enforce(ctx, LIMITS.savedPay, `user:${user.userId}`);
    const app = chatApp(ctx);
    if (!app) throw new AppError("CONFIRMATION_REQUIRED", "The person has to tap Pay on the order card.");
    const deps = ctx.services.commerce;
    const s = await confirmSavedPayment(deps, {
      userId: user.userId, app, cartId: input.cart_id, quoteId: input.quote_id, quoteHash: input.quote_hash, cardId: input.payment_method_ref, code: input.confirm_nonce,
    });
    const message = getTranslator(userLocale(ctx))(messageKey(s, deps.clock.now()));
    const data = {
      state: s.state, charged: s.charged, total_cents: s.totalCents, message,
      ...(s.order ? { order: { order_id: s.order.id, short_code: s.order.shortCode } } : {}), ...(s.reason ? { reason: s.reason } : {}),
    };
    return { ok: true, data, text: message };
  },
});
