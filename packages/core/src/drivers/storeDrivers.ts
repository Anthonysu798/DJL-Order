// A store's own drivers (05 §5): a manager adds name + mobile, the driver reads back the texted code and the manager
// types it in, so only a phone in the driver's hand gets delivery links. Numbers are sealed; screens see the last 4.
// A DRIVER_PHONE challenge can never open a session (verifySignIn refuses it).
import { AppError, type AddDriverBody, type DriverCodeSent, type DriversResponse, type LocaleCodeValue, type StoreDriver } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { isPersonName, screenMerchantText } from "@maple/domain";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { AuthCrypto, IdentityPolicy } from "../identity/index.ts";
import { assertPhoneCodeAllowed, codeSubject, nameInText, type OnboardingDeps } from "../onboarding/index.ts";
import { decryptPii, encryptPii } from "../pii/index.ts";

export const MAX_STORE_DRIVERS = 50;
/** Texts the code to the driver. Never logs the number or the code. */
export interface DriverCodeSender {
  sendDriverCode(m: { to: string; code: string; locale: string; store: string; challengeId: string }): Promise<void>;
}
export interface DriversDeps extends Pick<OnboardingDeps, "pool" | "clock"> {
  readonly piiKey: Uint8Array; readonly crypto: AuthCrypto; readonly policy: IdentityPolicy; readonly driverCodes: DriverCodeSender;
}

interface Row { id: string; display_name: string; phone_e164_enc: Buffer; phone_hash: Buffer; status: StoreDriver["status"]; locale: LocaleCodeValue; on_delivery: boolean }
const SELECT = `SELECT d.id, d.display_name, d.phone_e164_enc, d.phone_hash, d.status, d.locale,
  EXISTS (SELECT 1 FROM deliveries x WHERE x.driver_id = d.id AND x.status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')) AS on_delivery
  FROM store_drivers d WHERE d.store_id = $1`;

const wire = (piiKey: Uint8Array, r: Row): StoreDriver =>
  ({ driver_id: r.id, name: r.display_name, phone_last4: decryptPii(piiKey, r.phone_e164_enc).slice(-4), status: r.status, on_delivery: r.on_delivery });

async function oneDriver(tx: PoolClient, storeId: string, driverId: string): Promise<Row> {
  const { rows } = await tx.query<Row>(`${SELECT} AND d.id = $2 FOR UPDATE OF d`, [storeId, driverId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Driver not found");
  return rows[0];
}

/** STAFF+ pick a driver on the board; only MANAGER+ change the list. */
export async function listDrivers(deps: Pick<DriversDeps, "pool" | "piiKey">, actor: MerchantActor, storeId: string): Promise<DriversResponse> {
  requireRole(actor, storeId, "STAFF");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const { rows } = await tx.query<Row>(`${SELECT} AND d.status <> 'DEACTIVATED' ORDER BY d.created_at, d.id LIMIT ${MAX_STORE_DRIVERS}`, [storeId]);
    return { drivers: rows.map((r) => wire(deps.piiKey, r)) };
  });
}

interface Issued { readonly row: Row; readonly store: string }

/** Runs `pick` and stores a code for the driver it returns; the text goes out after commit. */
async function issueCode(deps: DriversDeps, actor: MerchantActor, storeId: string, pick: (tx: PoolClient, now: Date) => Promise<Row>): Promise<DriverCodeSent> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  const challengeId = uuidv7(now.getTime());
  const { code, hash } = deps.crypto.issueOtp(codeSubject(challengeId, storeId));
  const expiresAt = new Date(now.getTime() + deps.policy.otpTtlMs);
  const { row, store } = await withActor<Issued>(deps.pool, { ...merchantDbContext(actor), challengeId }, async (tx) => {
    const s = (await tx.query<{ name: string }>("SELECT name FROM stores WHERE id = $1 AND status <> 'RETIRED' FOR UPDATE", [storeId])).rows[0];
    if (!s) throw new AppError("NOT_FOUND", "Store not found");
    const picked = await pick(tx, now);
    await assertPhoneCodeAllowed(tx, { destination: picked.phone_hash, userId: actor.userId, now });
    await tx.query(
      `INSERT INTO auth_challenges (id, channel, destination_hash, user_id, purpose, code_hash, expires_at, created_at)
       VALUES ($1, 'SMS', $2, $3, 'DRIVER_PHONE', $4, $5, $6)`, [challengeId, picked.phone_hash, actor.userId, hash, expiresAt, now]);
    return { row: picked, store: nameInText(s.name) };
  });
  await deps.driverCodes.sendDriverCode({ to: decryptPii(deps.piiKey, row.phone_e164_enc), code, locale: row.locale, store, challengeId });
  return { driver: wire(deps.piiKey, row), challenge_id: challengeId, expires_at: expiresAt.toISOString() };
}

/** New number, or one that left before: both start as INVITED and need a fresh code. */
export async function addDriver(deps: DriversDeps, actor: MerchantActor, storeId: string, input: AddDriverBody): Promise<DriverCodeSent> {
  requireRole(actor, storeId, "MANAGER");
  const name = screenMerchantText("STORE_NAME", input.name); // it is texted to the driver and shown to customers
  if (name.status !== "OK" || !isPersonName(input.name)) throw new AppError("UNSAFE_TEXT", "This name can't be used. Remove links, contact details or instructions.", { field: "name" });
  return issueCode(deps, actor, storeId, async (tx, now) => {
    const phoneHash = deps.crypto.destinationHash(input.phone_e164);
    const seen = (await tx.query<{ status: string }>("SELECT status FROM store_drivers WHERE store_id = $1 AND phone_hash = $2 FOR UPDATE", [storeId, phoneHash])).rows[0];
    if (seen?.status === "ACTIVE") throw new AppError("VALIDATION_FAILED", "This number already belongs to one of your drivers", { field: "phone_e164", reason: "DRIVER_EXISTS" });
    const count = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM store_drivers WHERE store_id = $1 AND status <> 'DEACTIVATED' AND phone_hash <> $2", [storeId, phoneHash]);
    if ((count.rows[0]?.n ?? 0) >= MAX_STORE_DRIVERS) throw new AppError("VALIDATION_FAILED", "This store has the most drivers it can have", { reason: "TOO_MANY_DRIVERS" });
    const { rows } = await tx.query<{ id: string }>(
      `INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by, locale, created_at)
       VALUES ($1, $2, $3, $4, $5, 'INVITED', $6, $7, $8)
       ON CONFLICT (store_id, phone_hash) DO UPDATE SET display_name = EXCLUDED.display_name, phone_e164_enc = EXCLUDED.phone_e164_enc,
         status = 'INVITED', invited_by = EXCLUDED.invited_by, locale = EXCLUDED.locale, verified_at = NULL, deactivated_at = NULL
       RETURNING id`,
      [uuidv7(now.getTime()), storeId, name.text, encryptPii(deps.piiKey, input.phone_e164), phoneHash, actor.userId, input.locale, now]);
    return oneDriver(tx, storeId, rows[0]?.id ?? "");
  });
}

export async function resendDriverCode(deps: DriversDeps, actor: MerchantActor, storeId: string, driverId: string): Promise<DriverCodeSent> {
  return issueCode(deps, actor, storeId, async (tx) => {
    const d = await oneDriver(tx, storeId, driverId);
    if (d.status !== "INVITED") throw new AppError("INVALID_TRANSITION", "This driver does not need a code.", { status: d.status });
    return d;
  });
}

/** A wrong code is counted in a committed transaction before the error is raised, so retries cannot reset the counter. */
export async function confirmDriver(
  deps: Omit<DriversDeps, "driverCodes">, actor: MerchantActor, input: { storeId: string; driverId: string; challengeId: string; code: string },
): Promise<StoreDriver> {
  requireRole(actor, input.storeId, "MANAGER");
  const now = deps.clock.now();
  const result = await withActor(deps.pool, { ...merchantDbContext(actor), challengeId: input.challengeId }, async (tx) => {
    const d = await oneDriver(tx, input.storeId, input.driverId);
    const ch = (await tx.query<{ destination_hash: Buffer; code_hash: Buffer; attempts: number; expires_at: Date }>(
      `SELECT destination_hash, code_hash, attempts, expires_at FROM auth_challenges
       WHERE id = $1 AND purpose = 'DRIVER_PHONE' AND user_id = $2 AND consumed_at IS NULL FOR UPDATE`, [input.challengeId, actor.userId])).rows[0];
    const usable = ch && d.status === "INVITED" && ch.expires_at > now && ch.attempts < deps.policy.otpMaxAttempts && ch.destination_hash.equals(d.phone_hash);
    if (!usable) return "EXPIRED" as const;
    if (!deps.crypto.otpMatches(input.code, codeSubject(input.challengeId, input.storeId), ch.code_hash)) {
      await tx.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [input.challengeId]);
      return "WRONG_CODE" as const;
    }
    await tx.query("UPDATE auth_challenges SET consumed_at = $2 WHERE id = $1", [input.challengeId, now]);
    await tx.query("UPDATE store_drivers SET status = 'ACTIVE', verified_at = $2 WHERE id = $1", [d.id, now]);
    return wire(deps.piiKey, { ...d, status: "ACTIVE" });
  });
  if (result === "EXPIRED") throw new AppError("OTP_INVALID", "This code has expired. Send a new one.", { reason: result });
  if (result === "WRONG_CODE") throw new AppError("OTP_INVALID", "That code is not right. Check the latest text and try again.", { reason: result });
  return result;
}

/** History keeps the driver; no new deliveries. Somebody out with an order is reassigned or finished first. */
export async function removeDriver(deps: Pick<DriversDeps, "pool" | "clock">, actor: MerchantActor, storeId: string, driverId: string): Promise<{ removed: true }> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const d = await oneDriver(tx, storeId, driverId);
    if (d.on_delivery) throw new AppError("INVALID_TRANSITION", "This driver has a delivery on the go. Finish it or give it to someone else first.", { reason: "ON_DELIVERY" });
    await tx.query("UPDATE store_drivers SET status = 'DEACTIVATED', deactivated_at = $2 WHERE id = $1", [d.id, deps.clock.now()]);
    return { removed: true as const };
  });
}
