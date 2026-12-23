// Public surface of the cart module (specs/03 §1).
export { applyCartOps, cartSubtotalCents, type ApplyCartOpsResult } from "./applyCartOps.ts";
export { describeLines, quoteLines, unavailableLineIds, type QuoteLineSource, type QuoteLinesResult } from "./quoteLines.ts";
export { cleanCustomerText, type CleanedCustomerText } from "./customerText.ts";
export {
  FOR_PERSON_MAX, KITCHEN_NOTE_MAX, LINE_INSTRUCTIONS_MAX, MAX_CART_LINES, MAX_LINE_QTY,
  type CartDraft, type CartLimits, type CartLine, type CartMenu, type CartOp, type CartOptionPick, type CartWarning, type CartWarningCode,
} from "./types.ts";
