// The slice of the Stripe SDK the adapter uses, as an interface so tests inject a fake without network.
// A real `Stripe` instance is assignable to `StripeClientLike` (checked by `createStripeClient`). Params use the
// SDK's own param types so a renamed or removed parameter fails the type check; results are narrowed to the fields
// we read. One client per adapter (StripeClient instance pattern) — never the module-level key pattern.
// Docs: https://github.com/stripe/stripe-node#usage · https://docs.stripe.com/api/versioning
import Stripe from "stripe";

type Opts = Stripe.RequestOptions;
type Expandable<T extends { id: string }> = string | T | null;

export interface StripeChargeLike {
  readonly id: string;
  readonly application_fee?: Expandable<{ id: string }>;
  readonly payment_method_details?: { readonly card?: { readonly capture_before?: number; readonly brand?: string | null; readonly last4?: string | null; readonly fingerprint?: string | null; readonly wallet?: object | null } | null } | null;
}

export interface StripeApplicationFeeLike {
  readonly id: string;
  readonly account: string | { readonly id: string };
  readonly amount: number;
  readonly amount_refunded: number;
  readonly created: number;
  readonly livemode: boolean;
  /** Expanded with `data.charge` so the PaymentIntent of a direct charge can be matched to our payment row. */
  readonly charge: string | { readonly id: string; readonly payment_intent?: Expandable<{ id: string }> };
}

export interface StripeSessionLike {
  readonly id: string;
  readonly client_secret: string | null;
  readonly expires_at: number;
  readonly livemode: boolean;
  readonly status: string | null;
  readonly payment_intent: Expandable<{ id: string }>;
  readonly metadata: Readonly<Record<string, string>> | null;
}

export interface StripePaymentIntentLike {
  readonly id: string;
  readonly status: string;
  readonly amount: number;
  readonly amount_capturable: number;
  readonly amount_received: number;
  readonly currency: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly latest_charge: Expandable<StripeChargeLike>;
  readonly last_payment_error: { readonly code?: string; readonly decline_code?: string } | null;
}

export interface StripePaymentMethodLike {
  readonly id: string;
  readonly customer?: Expandable<{ id: string }>;
  readonly card?: { readonly brand: string; readonly last4: string; readonly exp_month: number; readonly exp_year: number; readonly fingerprint?: string | null } | null;
}

export interface StripeSetupIntentLike {
  readonly id: string;
  readonly client_secret: string | null;
  readonly status: string;
  readonly livemode: boolean;
  readonly created: number;
  readonly customer: Expandable<{ id: string }>;
  readonly payment_method: Expandable<StripePaymentMethodLike>;
}

export interface StripeRefundLike {
  readonly id: string;
  readonly status: string | null;
  readonly amount: number;
  readonly metadata: Readonly<Record<string, string>> | null;
}

export interface StripeRequirementEntryLike {
  readonly description: string;
  readonly minimum_deadline: { readonly status: string };
}

export interface StripeV2AccountLike {
  readonly id: string;
  readonly configuration?: {
    readonly merchant?: { readonly capabilities?: { readonly card_payments?: { readonly status: string } } } | null;
  } | null;
  readonly requirements?: { readonly entries?: readonly StripeRequirementEntryLike[] } | null;
}

export interface StripeEventLike {
  readonly id: string;
  readonly type: string;
  readonly account?: string;
  readonly created: number;
  readonly livemode: boolean;
  readonly data: { readonly object: unknown };
}

export interface StripeThinEventLike {
  readonly id: string;
  readonly type: string;
  readonly created: string;
  readonly livemode: boolean;
  readonly related_object?: object | null;
}

export interface StripeDisputeLike {
  readonly id: string;
  readonly payment_intent: string | { readonly id: string } | null;
  readonly amount: number;
  readonly reason: string | null;
  readonly status: string;
  readonly evidence_details?: { readonly due_by: number | null } | null;
}

export interface StripePayoutLike {
  readonly id: string;
  readonly amount: number;
  readonly currency: string;
  readonly status: string;
  readonly arrival_date: number;
  readonly failure_code: string | null;
  readonly livemode: boolean;
  readonly created: number;
}

export interface StripeClientLike {
  readonly checkout: {
    readonly sessions: {
      create(params: Stripe.Checkout.SessionCreateParams, options: Opts): Promise<StripeSessionLike>;
      retrieve(id: string, params: Stripe.Checkout.SessionRetrieveParams, options: Opts): Promise<StripeSessionLike>;
      expire(id: string, params: Stripe.Checkout.SessionExpireParams, options: Opts): Promise<StripeSessionLike>;
    };
  };
  readonly paymentIntents: {
    create(params: Stripe.PaymentIntentCreateParams, options: Opts): Promise<StripePaymentIntentLike>;
    retrieve(id: string, params: Stripe.PaymentIntentRetrieveParams, options: Opts): Promise<StripePaymentIntentLike>;
    capture(id: string, params: Stripe.PaymentIntentCaptureParams, options: Opts): Promise<StripePaymentIntentLike>;
    cancel(id: string, params: Stripe.PaymentIntentCancelParams, options: Opts): Promise<StripePaymentIntentLike>;
  };
  readonly customers: {
    create(params: Stripe.CustomerCreateParams, options: Opts): Promise<{ readonly id: string; readonly livemode: boolean }>;
    del(id: string, params: Stripe.CustomerDeleteParams, options: Opts): Promise<{ readonly id: string }>;
  };
  readonly setupIntents: {
    create(params: Stripe.SetupIntentCreateParams, options: Opts): Promise<StripeSetupIntentLike>;
  };
  readonly paymentMethods: {
    create(params: Stripe.PaymentMethodCreateParams, options: Opts): Promise<StripePaymentMethodLike>;
    retrieve(id: string, params: Stripe.PaymentMethodRetrieveParams, options: Opts): Promise<StripePaymentMethodLike>;
    detach(id: string, params: Stripe.PaymentMethodDetachParams, options: Opts): Promise<StripePaymentMethodLike>;
    list(params: Stripe.PaymentMethodListParams, options: Opts): Promise<{ readonly data: readonly { readonly id: string; readonly created: number }[] }>;
  };
  readonly refunds: {
    create(params: Stripe.RefundCreateParams, options: Opts): Promise<StripeRefundLike>;
    list(params: Stripe.RefundListParams, options: Opts): Promise<{ readonly data: readonly StripeRefundLike[]; readonly has_more: boolean }>;
  };
  readonly disputes: {
    retrieve(id: string, params: Stripe.DisputeRetrieveParams, options: Opts): Promise<StripeDisputeLike>;
  };
  readonly payouts: {
    retrieve(id: string, params: Stripe.PayoutRetrieveParams, options: Opts): Promise<StripePayoutLike>;
  };
  readonly applicationFees: {
    createRefund(id: string, params: Stripe.ApplicationFeeCreateRefundParams, options: Opts): Promise<{ readonly id: string }>;
    list(params: Stripe.ApplicationFeeListParams, options?: Opts): Promise<{ readonly data: readonly StripeApplicationFeeLike[]; readonly has_more: boolean }>;
  };
  readonly accountSessions: {
    create(params: Stripe.AccountSessionCreateParams, options: Opts): Promise<{ readonly client_secret: string }>;
  };
  readonly paymentMethodDomains: {
    create(params: Stripe.PaymentMethodDomainCreateParams, options: Opts): Promise<{ readonly apple_pay: { readonly status: string } }>;
  };
  readonly v2: {
    readonly core: {
      readonly accounts: {
        create(params: Stripe.V2.Core.AccountCreateParams, options: Opts): Promise<StripeV2AccountLike>;
        retrieve(id: string, params: Stripe.V2.Core.AccountRetrieveParams, options: Opts): Promise<StripeV2AccountLike>;
      };
    };
  };
  readonly webhooks: {
    constructEvent(payload: string, header: string, secret: string, tolerance: number): StripeEventLike;
  };
  parseEventNotification(payload: string, header: string, secret: string, tolerance: number): StripeThinEventLike;
}

export interface StripeClientConfig {
  readonly apiKey: string;
  readonly timeoutMs: number;
}

/**
 * Builds the one SDK client for an adapter. `maxNetworkRetries: 0`: retries are ours, not the SDK's. The worker
 * retries a create/capture/cancel/refund only with the SAME idempotency key (effect key from the outbox row), and an
 * unknown outcome (timeout, 5xx) is resolved by reading the object back (04 §6, AGENTS §5) — never by a blind retry.
 * apiVersion is left to the SDK default (Stripe.API_VERSION, pinned by the installed SDK version).
 */
export function createStripeClient(config: StripeClientConfig): StripeClientLike {
  const client: StripeClientLike = new Stripe(config.apiKey, {
    maxNetworkRetries: 0,
    timeout: config.timeoutMs,
    telemetry: false,
    appInfo: { name: "maple-payments" },
  });
  return client;
}
