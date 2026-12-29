// Builds route dependencies from a pool, a code sender and the auth pepper (SEC-013). Infrastructure (pool, email
// adapter) is created by container.ts; this file only binds @maple/auth crypto to the core ports.
import {
  createPasskeys, destinationHash, hashSessionToken, issueOtp, issueSessionToken, normalizeEmail, otpMatches,
  OTP_MAX_ATTEMPTS, OTP_MAX_PER_HOUR, OTP_TTL_MS, SESSION_TTL_MS,
} from "@maple/auth";
import { AppError } from "@maple/contracts";
import { countsTestOrders, systemClock, type AccountLinker, type AdminDeps, type CodeSender, type CommerceDeps, type CourierAccess, type CourierWebhookDeps, type DriverCodeSender, type FriendPhoneDeps, type FulfillmentDeps, type Geocoder, type PhotoCleaner, type StorePhoneCodeSender } from "@maple/core";
import { TERMS_VERSION } from "@maple/i18n/server";
import type { Pool } from "pg";
import type { ApiServices, TestCardDriver } from "./services.ts";

export interface ServiceInputs {
  readonly pool: Pool;
  /** Without sendStorePhoneCode / sendDriverCode those phone checks are unavailable (fail closed). */
  readonly sender: CodeSender & Partial<StorePhoneCodeSender & DriverCodeSender>;
  readonly geocoder: Geocoder;
  readonly pepper: Uint8Array;
  readonly clock?: ApiServices["clock"];
  readonly secureCookies?: boolean;
  readonly payments: CommerceDeps["payments"];
  /** The mock adapter in dev; null with Stripe. */
  readonly testCard?: TestCardDriver | null;
  readonly piiKey: Uint8Array;
  readonly webOrigin: string;
  /** Where the staff console lives; the web origin in local development. */
  readonly adminOrigin?: string | null;
  readonly env: string;
  readonly admin?: AdminDeps | null;
  /** Absent → friends can't join a group order (fail closed). */
  readonly groupPool?: Pool | null;
  /** What kind of line a number is; absent → unknown, so a person looks (never refused for it). */
  readonly lineOf?: FriendPhoneDeps["lineOf"];
  /** Courier + address geocoding (M7); absent → delivery refused (fail closed). */
  readonly fulfillment?: FulfillmentDeps;
  /** Absent or without `admin`: no restaurant can connect its own courier account. */
  readonly couriers?: { readonly access: CourierAccess; readonly verify: CourierWebhookDeps["verify"]; readonly livemode: boolean } | null;
  /** Absent: the tablet is the only way to take orders. */
  readonly pos?: ApiServices["pos"];
  readonly gstHstNumber?: string;
  /** Absent → order updates by push are not offered. */
  readonly pushPublicKey?: string | null;
  /** Absent → no file is accepted (fail closed). */
  readonly cleanPhoto?: PhotoCleaner;
  /** Absent → no assistant can be connected. */
  readonly accountLinker?: AccountLinker | null;
  /** A sign-in code could not be sent; the person has their answer already. */
  readonly onSendFailed?: (error: unknown) => void;
}

export function buildServices(inputs: ServiceInputs): ApiServices {
  const { pool, sender, geocoder, pepper, clock = systemClock, secureCookies = true, payments } = inputs;
  const crypto: ApiServices["crypto"] = {
    normalizeEmail,
    destinationHash: (n) => destinationHash(n, pepper),
    issueOtp: (id) => issueOtp(id, pepper),
    otpMatches: (code, id, stored) => otpMatches(code, id, stored, pepper),
    issueSessionToken: () => issueSessionToken(pepper),
  };
  const policy = { otpTtlMs: OTP_TTL_MS, otpMaxAttempts: OTP_MAX_ATTEMPTS, otpMaxPerHour: OTP_MAX_PER_HOUR, sessionTtlMs: SESSION_TTL_MS };
  const phoneCodes: ApiServices["phoneCodes"] = { sendStorePhoneCode: async (m) => {
    if (!sender.sendStorePhoneCode) throw new AppError("PROVIDER_UNAVAILABLE", "Text messages are not available right now. Try again later.");
    await sender.sendStorePhoneCode(m);
  } };
  return {
    ...(inputs.onSendFailed ? { onSendFailed: inputs.onSendFailed } : {}),
    accountLinker: inputs.accountLinker ?? null,
    pool, clock, sender, geocoder, secureCookies, geocodeAddress: inputs.fulfillment?.geocodeAddress ?? null,
    piiKey: inputs.piiKey,
    passkeys: createPasskeys(pepper, { SIGN_IN: { origin: inputs.webOrigin, name: "DJL Order" }, STAFF: { origin: inputs.adminOrigin ?? inputs.webOrigin, name: "DJL Order Admin" } }),
    phoneCodes, crypto, policy,
    growth: inputs.groupPool ? {
      pool: inputs.groupPool, clock, testOrders: countsTestOrders(inputs.env), webOrigin: inputs.webOrigin, crypto, policy, phoneCodes, tokenPepper: pepper, lineOf: inputs.lineOf ?? (async () => "UNKNOWN"),
    } : null,
    driverCodes: { sendDriverCode: async (m) => {
      if (!sender.sendDriverCode) throw new AppError("PROVIDER_UNAVAILABLE", "Text messages are not available right now. Try again later.");
      await sender.sendDriverCode(m);
    } },
    cleanPhoto: inputs.cleanPhoto ?? (async () => null),
    gstHstNumber: inputs.gstHstNumber ?? "", pushPublicKey: inputs.pushPublicKey ?? null,
    testCard: inputs.testCard ?? null,
    admin: inputs.admin ?? null,
    pos: inputs.pos ?? null, groupPool: inputs.groupPool ?? null,
    couriers: inputs.admin && inputs.couriers
      ? { pool: inputs.admin.pool, clock, access: inputs.couriers.access, key: inputs.couriers.access.key, verify: inputs.couriers.verify, webOrigin: inputs.webOrigin, livemode: inputs.couriers.livemode } : null,
    commerce: {
      pool, clock, payments, tokenPepper: pepper, piiKey: inputs.piiKey, webOrigin: inputs.webOrigin, termsVersion: TERMS_VERSION, env: inputs.env,
      normalizeEmail, emailHash: (normalized) => destinationHash(normalized, pepper),
      ...(inputs.fulfillment ? { fulfillment: inputs.fulfillment } : {}),
    },
    hashSession: (token) => hashSessionToken(token, pepper)?.toString("hex") ?? null,
  };
}
