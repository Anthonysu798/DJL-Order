// The signed-in customer's own account (07 UX-008, /v1/me/*). Returned only to the person themself, never cached.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { AddressProvince } from "../cart/index.ts";
import { LocaleCode } from "../locale/index.ts";
import { OrderSummary } from "../mcp/index.ts";

export const AccountView = z.strictObject({
  name: z.string().max(120).nullable(),
  email_masked: z.string().max(254).nullable(),
  locale: LocaleCode,
  /** Offers by email: off unless the person turned it on (CASL). */
  marketing_email: z.boolean(),
  /** Set once the person asked us to delete the account; `due_at` is the latest day it is done (PRIV-005). */
  deletion: z.strictObject({ requested_at: IsoInstant, due_at: IsoInstant }).nullable(),
});
export type AccountView = z.infer<typeof AccountView>;

export const AccountOrdersQuery = z.strictObject({ cursor: z.string().max(80).optional() });
export const AccountOrders = z.strictObject({ orders: z.array(OrderSummary).max(20), next_cursor: z.string().max(80).optional() });
export type AccountOrders = z.infer<typeof AccountOrders>;

export const AccountAddress = z.strictObject({
  address_id: Uuid, label: z.string().max(40).nullable(),
  /** Null when the stored line can no longer be read: the person can still see which address it is, and remove it. */
  line1: z.string().max(120).nullable(),
  line2: z.string().max(40).nullable(), city: z.string().max(80),
  province: z.string().length(2), postal_code: z.string().max(7), notes: z.string().max(280).nullable(),
  /** Offered first at checkout and to assistants. One per person. */
  is_default: z.boolean(),
});
export type AccountAddress = z.infer<typeof AccountAddress>;
export const AccountAddresses = z.strictObject({ addresses: z.array(AccountAddress).max(20) });
export type AccountAddresses = z.infer<typeof AccountAddresses>;

export const AddAddressBody = z.strictObject({
  label: z.string().trim().max(40).nullable().default(null),
  line1: z.string().trim().min(3).max(120), line2: z.string().trim().max(40).nullable().default(null), city: z.string().trim().min(1).max(60),
  province: AddressProvince, postal_code: z.string().trim().regex(/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/), notes: z.string().max(400).nullable().default(null),
});
export type AddAddressBody = z.infer<typeof AddAddressBody>;
export const AddAddressResult = z.strictObject({ address_id: Uuid });

export const SetMarketingBody = z.strictObject({ email: z.boolean(), locale: LocaleCode });
export type SetMarketingBody = z.infer<typeof SetMarketingBody>;
export const DeletionResult = z.strictObject({ requested_at: IsoInstant, due_at: IsoInstant });
export type DeletionResult = z.infer<typeof DeletionResult>;

/** "Get help" on an order (07 UX-009). */
export const OrderIssueBody = z.strictObject({
  category: z.enum(["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "ALLERGY_REACTION", "OTHER"]),
  description: z.string().trim().min(1).max(1_000),
});
export type OrderIssueBody = z.infer<typeof OrderIssueBody>;
/** `case_id` is where the photos go (07 UX-009). */
export const OrderIssueResult = z.strictObject({ case_id: Uuid, reference: z.string().length(8), priority: z.enum(["NORMAL", "HIGH", "URGENT"]) });
export type OrderIssueResult = z.infer<typeof OrderIssueResult>;
