// Public surface of the samples module (tests and local previews only; never imported by a widget entry).
export { fakeBridge, ok, toolError, type FakeBridge } from "./fakeBridge.ts";
export { paidStates, sampleOffer, samplePay } from "./savedPay.ts";
export {
  SAMPLE_TOKEN, sampleCart, sampleCheckout, sampleCompactMenu, sampleFullMenu, sampleOrder, sampleQuote, sampleSearch,
} from "./payloads.ts";
