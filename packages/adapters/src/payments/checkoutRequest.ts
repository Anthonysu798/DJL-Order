// Guards shared by every payments provider before a Checkout Session is created (04 §4: "line_items … must sum to
// quote.total_cents"). Money is integer cents; a mismatch is our bug, so it fails as INVALID_REQUEST before any
// network call. Error messages carry amounts only, never names, emails or line text.
import { PaymentsProviderError, type ChargeLineInput, type CheckoutSessionRequest } from "./types.ts";

function isCents(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function assertLine(line: ChargeLineInput, index: number): void {
  if (!isCents(line.unitAmountCents)) throw new PaymentsProviderError("INVALID_REQUEST", `Line ${index}: unit amount must be non-negative integer cents`);
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new PaymentsProviderError("INVALID_REQUEST", `Line ${index}: quantity must be a positive integer`);
  if (line.name.trim().length === 0) throw new PaymentsProviderError("INVALID_REQUEST", `Line ${index}: name is empty`);
}

/** Sum of lines in cents; throws when it is not exactly `totalCents` or any amount is not integer cents. */
export function assertCheckoutRequest(req: CheckoutSessionRequest): void {
  if (req.lines.length === 0) throw new PaymentsProviderError("INVALID_REQUEST", "Checkout has no lines");
  if (req.lines.length > 100) throw new PaymentsProviderError("INVALID_REQUEST", "Checkout has more than 100 lines");
  req.lines.forEach(assertLine);
  if (!isCents(req.totalCents) || req.totalCents === 0) throw new PaymentsProviderError("INVALID_REQUEST", "Total must be positive integer cents");
  if (!isCents(req.applicationFeeCents)) throw new PaymentsProviderError("INVALID_REQUEST", "Application fee must be non-negative integer cents");
  if (req.applicationFeeCents >= req.totalCents) throw new PaymentsProviderError("INVALID_REQUEST", "Application fee must be less than the total");
  const sum = req.lines.reduce((acc, line) => acc + line.unitAmountCents * line.quantity, 0);
  if (!Number.isSafeInteger(sum) || sum !== req.totalCents) {
    throw new PaymentsProviderError("INVALID_REQUEST", `Lines sum to ${sum} cents but total is ${req.totalCents} cents`);
  }
  if (req.statementDescriptorSuffix !== null && req.statementDescriptorSuffix.length > 22) {
    throw new PaymentsProviderError("INVALID_REQUEST", "Statement descriptor suffix is longer than 22 characters");
  }
}
