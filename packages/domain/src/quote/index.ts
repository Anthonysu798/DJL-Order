// Public surface of the quote module (specs/03 §4, 04 §4).
export {
  aggregateTax, buildQuoteBody, courierBilledTo, quoteKind, type QuoteBody, type QuoteBodyDelivery, type QuoteDeliveryInput, type QuoteBodyInput, type QuoteBodyLine, type QuoteTaxRow, type ServiceFeePayer,
} from "./quoteBody.ts";
export {
  QUOTE_TTL_MS, chargeLines, diffQuotes, quoteExpiry,
  type ChargeLine, type ChargeLineKind, type QuoteDiff, type QuoteDiffField, type QuoteExpiry, type QuoteExpiryInput,
} from "./quoteRules.ts";
