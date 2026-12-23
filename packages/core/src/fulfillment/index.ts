// Public surface of the fulfillment module (specs/05 §3: delivery options, quotes, drop-off).
export { COURIER_QUOTE_LIMIT, quoteExactOptions, type ExactOption, type ExactOptionsResult } from "./exactOptions.ts";
export { courierEnabled, loadDeliveryFacts, zoneCheck, type DeliveryFacts, type ZoneCheck } from "./deliveryFacts.ts";
export { cartFoodCents, deliveryWays, feeFor, type DeliveryUnavailable, type DeliveryWays } from "./deliveryFee.ts";
export { deliveryForQuote, refuseDelivery, type QuoteDelivery, type QuoteDeliveryArgs } from "./deliveryForQuote.ts";
export { getDeliveryOptions, type DeliveryOptionsInput } from "./deliveryOptions.ts";
export { loadCartDeliveryQuote, wayOf, type DeliveryQuoteRow, type DeliveryWay } from "./deliveryQuoteRows.ts";
export { dropoffHash, dropoffSummary, openDropoff, sealDropoff, type DropoffSnapshot } from "./dropoff.ts";
export { estimateDelivery } from "./estimate.ts";
export { assertDeliveryStillOffered, type StillOfferedArgs } from "./deliveryStillOffered.ts";
