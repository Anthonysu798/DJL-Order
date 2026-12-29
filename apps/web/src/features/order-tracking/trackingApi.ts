// Browser calls for the tracking page (apps/api routes/orderTracking.ts). The capability travels only in the
// `X-Tracking-Token` header — never in the path or query — and responses are `no-store`. 404 = wrong or expired
// token, or no such order: the page shows one calm "link isn't valid" state for all three.
import type { CancelReason as CancelReasonSchema, NoCourierChoice, OrderIssueBody, OrderIssueResult, OrderRating, OrderRatingView, OrderReceipt, OrderSupportThread, PushOffer, PushSubscribeBody, RateOrderBody, WebReorderResult } from "@maple/contracts";
import { apiCall, apiData } from "../api/index.ts";
import type { CancelResult, TrackedOrder } from "./trackingModel.ts";

export type CancelReason = (typeof CancelReasonSchema)["options"][number];
export const CANCEL_REASONS: readonly CancelReason[] = ["CHANGED_MIND", "ORDERED_BY_MISTAKE", "TOO_SLOW", "OTHER"];

const enc = encodeURIComponent;
/** Without a link token the signed-in session proves the order (07 UX-008). */
const auth = (token: string | null): Record<string, string> => (token ? { "X-Tracking-Token": token } : {});

export const trackingApi = {
  get: (orderId: string, token: string | null) =>
    apiData<TrackedOrder>("GET", `/v1/orders/${enc(orderId)}/track`, undefined, undefined, auth(token)),
  receipt: (orderId: string, token: string | null) => apiData<OrderReceipt>("GET", `/v1/orders/${enc(orderId)}/receipt`, undefined, undefined, auth(token)),
  rating: (orderId: string, token: string | null) => apiData<OrderRatingView>("GET", `/v1/orders/${enc(orderId)}/track/rating`, undefined, undefined, auth(token)),
  rate: (orderId: string, token: string | null, body: RateOrderBody) => apiData<OrderRating>("POST", `/v1/orders/${enc(orderId)}/track/rating`, body, undefined, auth(token)),
  /** `idem` is held by the confirm dialog so a retried tap replays instead of repeating (AGENTS §5). */
  cancel: (orderId: string, token: string | null, reason: CancelReason, idem: string) =>
    apiData<CancelResult>("POST", `/v1/orders/${enc(orderId)}/track/cancel`, { reason }, idem, auth(token)),
  withoutCourier: (orderId: string, token: string | null, choice: NoCourierChoice, idem: string) =>
    apiData<TrackedOrder>("POST", `/v1/orders/${enc(orderId)}/track/no-courier`, { choice }, idem, auth(token)),
  /** "Order again": the signed-in customer's own order only (the account's route, which answers without an envelope).
   * `idem` is held by the caller, so a retried tap finds the same cart instead of filling another. */
  reorder: (orderId: string, idem: string) => apiCall<WebReorderResult>("POST", `/v1/me/orders/${enc(orderId)}/reorder`, undefined, { "Idempotency-Key": idem }),
  /** The key a browser needs to accept DJL Order's notices; null while they are not offered. */
  pushOffer: () => apiData<PushOffer>("GET", "/v1/push"),
  follow: (orderId: string, token: string | null, sub: PushSubscribeBody) =>
    apiData<undefined>("POST", `/v1/orders/${enc(orderId)}/track/push`, sub, undefined, auth(token)),
  unfollow: (orderId: string, token: string | null, endpoint: string) =>
    apiData<undefined>("DELETE", `/v1/orders/${enc(orderId)}/track/push`, { endpoint }, undefined, auth(token)),
  report: (orderId: string, token: string | null, body: OrderIssueBody) =>
    apiData<OrderIssueResult>("POST", `/v1/orders/${enc(orderId)}/track/issue`, body, undefined, auth(token)),
  /** `idem` belongs to the photo, so trying again after a lost answer doesn't add it twice. */
  photo: (orderId: string, token: string | null, caseId: string, photo: Blob, idem: string) =>
    apiData<undefined>("POST", `/v1/orders/${enc(orderId)}/track/issues/${enc(caseId)}/photos`, photo, idem, auth(token)),
  support: (orderId: string, token: string | null) => apiData<OrderSupportThread>("GET", `/v1/orders/${enc(orderId)}/track/support`, undefined, undefined, auth(token)),
  /** `idem` stays the same until the words change, so a retried send arrives once. */
  answer: (orderId: string, token: string | null, caseId: string, body: string, idem: string) =>
    apiData<OrderSupportThread>("POST", `/v1/orders/${enc(orderId)}/track/support`, { case_id: caseId, body }, idem, auth(token)),
};
