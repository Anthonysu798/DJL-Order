// Accounts v2 connected-account params, readiness mapping and embedded-component sessions (04 §2).
// Docs (fetched 2026-12-20):
//   https://docs.stripe.com/api/v2/core/accounts/create.md  (dashboard, defaults.responsibilities, include values)
//   https://docs.stripe.com/api/v2/core/accounts/object.md  (configuration.merchant.capabilities.card_payments.status,
//                                                             requirements.entries[].minimum_deadline.status)
//   https://docs.stripe.com/connect/accounts-v2.md
//   https://docs.stripe.com/connect/get-started-connect-embedded-components.md
// Readiness comes ONLY from the v2 card_payments capability status — never v1 `charges_enabled` (04 §2).
import type Stripe from "stripe";
import type { AccountReadiness, CardPaymentsStatus, CreateConnectedAccountInput, EmbeddedComponentName } from "../types.ts";
import type { StripeV2AccountLike } from "./stripeClient.ts";

/** Fields to include on create/retrieve: v2 returns null for these unless asked. */
export const ACCOUNT_INCLUDE: Stripe.V2.Core.AccountRetrieveParams["include"] = ["configuration.merchant", "requirements"];

export function connectedAccountParams(input: CreateConnectedAccountInput): Stripe.V2.Core.AccountCreateParams {
  return {
    contact_email: input.contactEmail,
    display_name: input.displayName,
    identity: { country: "ca" },
    dashboard: "full",
    configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    defaults: {
      currency: "cad",
      responsibilities: { fees_collector: "stripe", losses_collector: "stripe" },
      locales: ["en-CA"],
    },
    metadata: { merchant_id: input.merchantId },
    include: ["configuration.merchant", "identity", "requirements"],
  };
}

export function mapCardPaymentsStatus(status: string | undefined): CardPaymentsStatus {
  switch (status) {
    case "active": return "active";
    case "pending": return "pending";
    case "restricted":
    case "rejected":
    case "unsupported": return "inactive";
    default: return "none";
  }
}

const DUE_NOW: ReadonlySet<string> = new Set(["currently_due", "past_due"]);

/** Requirement descriptions (machine-readable ids, no PII) that are due now or past due. */
export function accountReadiness(account: StripeV2AccountLike): AccountReadiness {
  const status = account.configuration?.merchant?.capabilities?.card_payments?.status;
  const entries = account.requirements?.entries ?? [];
  const due = entries.filter((e) => DUE_NOW.has(e.minimum_deadline.status)).map((e) => e.description);
  return { cardPayments: mapCardPaymentsStatus(status), requirementsDue: [...new Set(due)] };
}

type Components = Stripe.AccountSessionCreateParams.Components;

// Features: accounts use the full Dashboard with Stripe-owned losses, so Stripe user authentication stays on and
// Stripe collects bank details. Capture and refunds stay OFF in the UI: they must go through our order flow so the
// ledger, outbox and refund matrix (04 §6–§7) stay the single source of truth. Disputes are the merchant's (04 §8).
const COMPONENT_CONFIG: { readonly [K in EmbeddedComponentName]: NonNullable<Components[K]> } = {
  account_onboarding: { enabled: true, features: { external_account_collection: true } },
  notification_banner: { enabled: true, features: { external_account_collection: true } },
  account_management: { enabled: true, features: { external_account_collection: true } },
  payments: { enabled: true, features: { refund_management: false, dispute_management: true, capture_payments: false } },
  payouts: { enabled: true, features: { standard_payouts: true, instant_payouts: false, edit_payout_schedule: true, external_account_collection: true } },
  disputes_list: { enabled: true, features: { refund_management: false, dispute_management: true, capture_payments: false } },
};

export function accountSessionComponents(names: readonly EmbeddedComponentName[]): Components {
  const components: Components = {};
  for (const name of names) {
    switch (name) {
      case "account_onboarding": components.account_onboarding = COMPONENT_CONFIG.account_onboarding; break;
      case "notification_banner": components.notification_banner = COMPONENT_CONFIG.notification_banner; break;
      case "account_management": components.account_management = COMPONENT_CONFIG.account_management; break;
      case "payments": components.payments = COMPONENT_CONFIG.payments; break;
      case "payouts": components.payouts = COMPONENT_CONFIG.payouts; break;
      case "disputes_list": components.disputes_list = COMPONENT_CONFIG.disputes_list; break;
    }
  }
  return components;
}
