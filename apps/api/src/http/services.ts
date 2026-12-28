// Use-case dependencies the routes need, built by container.ts (the only place that wires infrastructure).
import type { AccountLinker, AdminDeps, AuthCrypto, CodeSender, CommerceDeps, CourierSettingsDeps, CourierWebhookDeps, DriverCodeSender, FriendPhoneDeps, FulfillmentDeps, Geocoder, IdentityPolicy, MyGrowthDeps, PasskeyCrypto, PhotoCleaner, StorePhoneCodeSender } from "@maple/core";
import type { Pool } from "pg";
import type { TillServices } from "./tillServices.ts";

type Clock = { now(): Date };

export interface ApiServices {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly crypto: AuthCrypto;
  /** WebAuthn checks, bound to the web address (sign-in) and the console address (staff). */
  readonly passkeys: PasskeyCrypto;
  readonly sender: CodeSender;
  /** null: no sign-in service for assistants yet, so nobody can connect an account. */
  readonly accountLinker: AccountLinker | null;
  /** Texts the store phone code (08 §3 step 3). */
  readonly phoneCodes: StorePhoneCodeSender;
  /** Texts a new driver their code (05 §5). */
  readonly driverCodes: DriverCodeSender;
  /** Encrypts invite addresses until their email is sent. */
  readonly piiKey: Uint8Array;
  readonly policy: IdentityPolicy;
  readonly geocoder: Geocoder;
  /** Street address → point, for a new restaurant's position; null = its postal code's centre. */
  readonly geocodeAddress: FulfillmentDeps["geocodeAddress"];
  /** HMAC of a presented session cookie, hex; null for anything malformed. */
  hashSession(token: string | undefined): string | null;
  /** Cookies get the Secure attribute (always, except plain-http local dev). */
  readonly secureCookies: boolean;
  /** Cart → quote → checkout → payment use cases (specs/03, 04). */
  readonly commerce: CommerceDeps;
  /** DJL Order's own GST/HST number for statements; empty until registered. */
  readonly gstHstNumber: string;
  /** What a browser needs to accept our push messages; null: not offered. */
  readonly pushPublicKey: string | null;
  /** Rewrites an uploaded photo without its metadata (SEC-073). */
  readonly cleanPhoto: PhotoCleaner;
  /** Present only with PAYMENTS_ADAPTER=mock: drives the dev test-card panel. Never in production. */
  readonly testCard: TestCardDriver | null;
  /** Restaurants' tills (02 §10), on the app_system pool; null without that pool or without any till's settings. */
  readonly pos: TillServices | null;
  /** Audited admin services on the app_system pool (09); null when ADMIN_DATABASE_URL is not set. */
  readonly admin: AdminDeps | null;
  /** app_system, for friends in a group order only: they have no rights in the database themselves. Null → no group orders. */
  readonly groupPool: Pool | null;
  /** Credits, invitations and rewards (M11 §4.4), on the app_system pool; null when that is not set. */
  readonly growth: (MyGrowthDeps & FriendPhoneDeps) | null;
  /** Restaurants' own courier accounts (M11 §4.6), on the app_system pool; null when that is not set. */
  readonly couriers: (CourierSettingsDeps & CourierWebhookDeps) | null;
}

/** The mock adapter's dev driver, seen structurally so the edge never imports adapters (docs/CODEBASE.md §3). */
export interface TestCardDriver {
  confirmTestCard(clientSecret: string, outcome: "authorize" | "decline"): ReadonlyArray<{ readonly rawBody: string; readonly signatureHeader: string }>;
}
