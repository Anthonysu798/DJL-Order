// Browser calls for the public checkout (specs/03 §6). The checkout cookie `chk_<id>` is httpOnly and set by the
// API; every write carries an Idempotency-Key chosen by the caller so a retry replays (AGENTS §5).
import type {
  CheckoutAddressBody, CheckoutContactBody, CheckoutReview, MockPaymentAction, PayCheckoutResponse, RefreshCheckoutResponse, TipInput,
} from "@maple/contracts";
import { apiData } from "../api/index.ts";

const enc = encodeURIComponent;

export const checkoutApi = {
  /** Exchanges the one-time link key for the checkout cookie. */
  open: (id: string, key: string, idem: string) => apiData<CheckoutReview>("POST", `/v1/checkouts/${enc(id)}/session`, { key }, idem),
  /** EC-061: the signed-in owner continues on this device. */
  resume: (id: string) => apiData<CheckoutReview>("POST", `/v1/checkouts/${enc(id)}/resume`),
  get: (id: string) => apiData<CheckoutReview>("GET", `/v1/checkouts/${enc(id)}`),
  contact: (id: string, body: CheckoutContactBody, idem: string) => apiData<CheckoutReview>("POST", `/v1/checkouts/${enc(id)}/contact`, body, idem),
  address: (id: string, body: CheckoutAddressBody, idem: string) => apiData<RefreshCheckoutResponse>("POST", `/v1/checkouts/${enc(id)}/address`, body, idem),
  tip: (id: string, tip: TipInput, idem: string) => apiData<RefreshCheckoutResponse>("POST", `/v1/checkouts/${enc(id)}/tip`, { tip }, idem),
  cutlery: (id: string, cutlery: boolean, idem: string) => apiData<CheckoutReview>("POST", `/v1/checkouts/${enc(id)}/cutlery`, { cutlery }, idem),
  refresh: (id: string, idem: string) => apiData<RefreshCheckoutResponse>("POST", `/v1/checkouts/${enc(id)}/refresh`, undefined, idem),
  pay: (id: string, idem: string) => apiData<PayCheckoutResponse>("POST", `/v1/checkouts/${enc(id)}/pay`, undefined, idem),
  abandon: (id: string, idem: string) => apiData<{ cart_id: string }>("POST", `/v1/checkouts/${enc(id)}/abandon`, undefined, idem),
  /** Dev only (PAYMENTS_ADAPTER=mock): the test card panel tells the mock processor what to do. */
  mockConfirm: (body: MockPaymentAction, idem: string) => apiData<{ ok: true }>("POST", "/v1/dev/mock-payments/confirm", body, idem),
};
