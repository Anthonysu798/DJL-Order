// Merchant payments setup (specs/04 §2) and the internal webhook job payload (04 §5).
import { z } from "zod";
import { Uuid } from "../auth/index.ts";
import { PaymentProviderWire } from "./checkout.ts";

export const CardPaymentsStatus = z.enum(["active", "pending", "inactive", "none"]);

export const PaymentsReadinessView = z.strictObject({
  provider: PaymentProviderWire,
  connected: z.boolean(),
  card_payments: CardPaymentsStatus,
  requirements_due: z.array(z.string().max(120)).max(100),
});
export type PaymentsReadinessView = z.infer<typeof PaymentsReadinessView>;

/** Connect embedded components the merchant dashboard may mount (04 §2). */
export const EmbeddedComponent = z.enum(["account_onboarding", "notification_banner", "account_management", "payments", "payouts", "disputes_list"]);

export const AccountSessionBody = z.strictObject({ store_id: Uuid, components: z.array(EmbeddedComponent).min(1).max(6) });
export type AccountSessionBody = z.infer<typeof AccountSessionBody>;
export const ConnectPaymentsBody = z.strictObject({ store_id: Uuid });
export type ConnectPaymentsBody = z.infer<typeof ConnectPaymentsBody>;
export const AccountSessionResponse = z.strictObject({
  provider: PaymentProviderWire,
  client_secret: z.string().min(10).max(400),
  publishable_key: z.string().max(200).nullable(),
});
export type AccountSessionResponse = z.infer<typeof AccountSessionResponse>;

/** Queued after an inbound webhook is recorded; the processor re-retrieves the object before acting (04 §5 step 4). */
export const PaymentWebhookJob = z.strictObject({
  inbound_webhook_id: Uuid,
  provider: z.enum(["stripe", "mock"]),
  event_type: z.string().max(120),
  account: z.string().max(64).nullable(),
  object_id: z.string().max(120),
});
export type PaymentWebhookJob = z.infer<typeof PaymentWebhookJob>;

/** Dev/test only (PAYMENTS_ADAPTER=mock): what the test card panel asks the mock processor to do. */
export const MockPaymentAction = z.strictObject({ client_secret: z.string().min(10).max(400), outcome: z.enum(["authorize", "decline"]) });
export type MockPaymentAction = z.infer<typeof MockPaymentAction>;
/** Dev only: which test card the person types on the account page. */
export const MockCardAction = z.strictObject({ client_secret: z.string().min(10).max(400), card: z.enum(["works", "declines", "bank_check"]) });
export type MockCardAction = z.infer<typeof MockCardAction>;
