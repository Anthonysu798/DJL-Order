// Dependencies and actors for the cart → quote → checkout → payment use cases (specs/03, 04).
import { createHmac, randomBytes } from "node:crypto";
import type { AddressQuery, DeliveryAdapter, GeocodedAddress, PaymentsAdapter } from "@maple/adapters";
import type { DbActorContext } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";

export interface CommerceDeps {
  /** app_rw pool: every query runs under the customer's RLS context. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly payments: PaymentsAdapter;
  /** ≥ 32 bytes. Keys HMACs of guest cart tokens, checkout link keys and checkout page cookies. */
  readonly tokenPepper: Uint8Array;
  /** 32 bytes. AES-256-GCM key for guest contact details on checkouts (CHK-007). */
  readonly piiKey: Uint8Array;
  /** Normalizes an email (lower-case, trimmed) or returns null when it is not an address. */
  readonly normalizeEmail: (email: string) => string | null;
  /** Same HMAC as sign-in uses for users.email_hash, so a guest's light account links to a later sign-in. */
  readonly emailHash: (normalized: string) => Buffer;
  /** Public origin of the web app, e.g. https://www.maple.test (checkout links). */
  readonly webOrigin: string;
  /** The terms a customer agrees to by tapping Pay (S6): TERMS_VERSION, kept next to the legal text in packages/i18n. */
  readonly termsVersion: string;
  /** "local" | "ci" | "staging" | "production" (Stripe metadata). */
  readonly env: string;
  /** Delivery (05 §3). Absent or null parts = delivery unavailable (fail closed). */
  readonly fulfillment?: FulfillmentDeps;
}

export interface FulfillmentDeps {
  /** The courier on DJL Order's own account: the practice one in local development, none elsewhere. */
  readonly courier: DeliveryAdapter | null;
  /** The restaurant's own courier account (M11 §4.6): opens it for a price, and hears when the company refused it. Absent
   *  where no keys may be (the chat server): prices are then estimates and the page asks for the exact one. */
  readonly ownCourier?: {
    open(storeId: string, accountId: string): Promise<DeliveryAdapter | null>;
    refused(r: { readonly storeId: string; readonly accountId: string; readonly adapter: DeliveryAdapter; readonly error: unknown }): Promise<unknown>;
  } | null;
  /** Street address → point + quality (05 §3.2). */
  readonly geocodeAddress: ((q: AddressQuery) => Promise<GeocodedAddress | null>) | null;
  /** Postal code / FSA → centroid, for ESTIMATE options (06 §5.7). */
  readonly resolvePostal: ((postalCode: string) => Promise<{ lat: number; lng: number } | null>) | null;
}

/** Who is acting on a cart. A guest is proven by a cart token or a checkout page cookie, resolved before this. */
export type CustomerActor =
  | { readonly kind: "user"; readonly userId: string }
  | { readonly kind: "guest_cart"; readonly cartId: string };

export function customerDbContext(actor: CustomerActor): DbActorContext {
  return actor.kind === "user"
    ? { kind: "customer", userId: actor.userId, actorKey: `user:${actor.userId}` }
    : { kind: "guest", guestCartIds: [actor.cartId], actorKey: `guest:${actor.cartId}` };
}

export function actorKey(actor: CustomerActor): string {
  return actor.kind === "user" ? `user:${actor.userId}` : `guest:${actor.cartId}`;
}

export type TokenPurpose = "cart" | "checkout_link" | "checkout_page" | "saved_pay" | "group_join" | "group_member";

/** Domain-separated HMAC: a value valid for one purpose can never be replayed as another. */
export function tokenHash(pepper: Uint8Array, purpose: TokenPurpose, token: string): Buffer {
  if (pepper.length < 32) throw new Error("token pepper must be at least 32 bytes");
  return createHmac("sha256", pepper).update(`${purpose}\u0000${token}`, "utf8").digest();
}

/** 32 random bytes, base64url (43 chars). */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
