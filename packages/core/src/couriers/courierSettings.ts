// Settings → Couriers (M11 §4.6, 08 §7): an owner connects, checks or disconnects the restaurant's own courier account.
// Runs on the app_system pool because the restaurant's database role can't read keys, so who may do it is decided here.
// The company is asked before the transaction, never inside it, and with a read that books nothing.
import { AppError, type ConnectCourierBody, type StoreCouriers } from "@maple/contracts";
import type { Clock } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { Pool, PoolClient } from "pg";
import { requireRole, type MemberRole, type MerchantActor } from "../access/index.ts";
import { openCredentials, revokeCredentials, rotateCredentials, sealCredentials } from "../credentials/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { adapterFor, openCourier, type CourierAccess, type CourierSecret } from "./courierAccess.ts";
import { checkCourier } from "./courierRefused.ts";
import { auditCourier, ON_THE_ROAD, ON_THE_ROAD_MS, storeCouriers, type StorePlace } from "./courierRows.ts";

export const COURIER_RECENT_AUTH_MS = 10 * 60_000;
/** Each try asks a courier company about keys: not a way to test stolen ones. */
const CONNECT_LIMIT: SharedLimit = { name: "courier.connect", max: 10, windowMs: 3_600_000 };
/** "Check again" asks the company too. */
const CHECK_LIMIT: SharedLimit = { name: "courier.check", max: 20, windowMs: 3_600_000 };

export interface CourierSettingsDeps {
  /** app_system pool. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly access: CourierAccess;
  /** The website passes /v1 on to the api, so the companies call us there. */
  readonly webOrigin: string;
  /** false outside production: test couriers, test money. */
  readonly livemode: boolean;
}
export interface OwnerStep { readonly actor: MerchantActor; readonly storeId: string; readonly recentAuthAt: Date | null }

/** app_system sees every row, so the actor's own merchants are named here, as in pos/ownStore.ts; anybody else's store is a 404 (RT-021). */
export async function placeOf(tx: PoolClient, actor: Pick<MerchantActor, "merchantIds">, storeId: string): Promise<StorePlace> {
  const r = (await tx.query<{ province: string; city: string }>("SELECT province, city FROM stores WHERE id = $1 AND merchant_id = ANY($2::uuid[])", [storeId, [...actor.merchantIds]])).rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Store not found");
  return { storeId, ...r };
}

export const readView = async (tx: PoolClient, deps: Pick<CourierSettingsDeps, "access" | "webOrigin" | "clock">, actor: Pick<MerchantActor, "merchantIds">, storeId: string): Promise<StoreCouriers> =>
  storeCouriers(tx, await placeOf(tx, actor, storeId), { access: deps.access, webOrigin: deps.webOrigin, now: deps.clock.now() });

export function assertOwner(deps: Pick<CourierSettingsDeps, "clock">, s: OwnerStep, role: MemberRole = "OWNER"): Date {
  requireRole(s.actor, s.storeId, role);
  const now = deps.clock.now();
  if (!s.recentAuthAt || now.getTime() - s.recentAuthAt.getTime() > COURIER_RECENT_AUTH_MS) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
  }
  return now;
}

export async function getStoreCouriers(deps: CourierSettingsDeps, actor: MerchantActor, storeId: string): Promise<StoreCouriers> {
  requireRole(actor, storeId, "MANAGER");
  return inSystemTx(deps.pool, (tx) => readView(tx, deps, actor, storeId));
}

/** The keys as they are sealed, and the account number they belong to. DoorDash has no customer number: its developer id is it. */
function given(body: ConnectCourierBody): { readonly customerId: string; readonly secret: CourierSecret } {
  if (body.provider === "UBER_DIRECT") return { customerId: body.customer_id, secret: { clientId: body.client_id, clientSecret: body.client_secret } };
  if (body.provider === "DOORDASH_DRIVE") return { customerId: body.developer_id, secret: { developerId: body.developer_id, keyId: body.key_id, signingSecret: body.signing_secret } };
  return { customerId: "practice", secret: {} };
}

async function assertKeysWork(deps: CourierSettingsDeps, provider: ConnectCourierBody["provider"], g: ReturnType<typeof given>): Promise<void> {
  let adapter;
  try {
    adapter = adapterFor(deps.access, { provider, externalCustomerId: g.customerId, externalStoreId: null, livemode: deps.livemode }, g.secret);
  } catch {
    adapter = null; // the factory refuses an id it could not put into an address
  }
  const answer = adapter ? await checkCourier(adapter) : "REFUSED";
  if (answer === "REFUSED") throw new AppError("VALIDATION_FAILED", "The courier company didn't accept these keys. Copy them again.", { reason: "KEYS_REFUSED" });
  if (answer === "NO_ANSWER") throw new AppError("PROVIDER_UNAVAILABLE", "The courier company didn't answer. Try again in a few minutes.");
}

interface Existing { id: string; external_customer_id: string; credentials_id: string | null }

/** New keys for the same account number replace the old ones and put a stopped account back. */
async function save(tx: PoolClient, deps: CourierSettingsDeps, s: OwnerStep, provider: ConnectCourierBody["provider"], g: ReturnType<typeof given>, now: Date): Promise<void> {
  await tx.query("SELECT 1 FROM stores WHERE id = $1 FOR UPDATE", [s.storeId]); // two owners at once: one after the other
  const old = (await tx.query<Existing>(
    "SELECT id, external_customer_id, credentials_id FROM courier_accounts WHERE store_id = $1 AND provider = $2 AND status <> 'DISCONNECTED' FOR UPDATE", [s.storeId, provider])).rows[0];
  if (old && old.external_customer_id !== g.customerId) {
    throw new AppError("INVALID_TRANSITION", "Another account of this company is connected. Disconnect it first.", { reason: "OTHER_ACCOUNT" });
  }
  const { key } = deps.access;
  const seal = async () => (provider === "MOCK" || !key ? null
    : (await sealCredentials(tx, key, { storeId: s.storeId, provider, secret: g.secret, userId: s.actor.userId, now })).id);
  if (old) {
    if (old.credentials_id && key && provider !== "MOCK") {
      const before = await openKept(tx, key, old.credentials_id);
      await rotateCredentials(tx, key, old.credentials_id, { ...(before ? { webhookSecret: before } : {}), ...g.secret }, null, now);
    }
    await tx.query("UPDATE courier_accounts SET status = 'ACTIVE', last_error = NULL, checked_at = $2, version = version + 1 WHERE id = $1", [old.id, now]);
    return auditCourier(tx, { storeId: s.storeId, userId: s.actor.userId, action: "courier.keys_replaced", accountId: old.id, after: { provider }, now });
  }
  const id = uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO courier_accounts (id, store_id, provider, external_customer_id, setup, credentials_id, status, livemode, connected_by, connected_at, checked_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $8, $9, $9)`,
    [id, s.storeId, provider, g.customerId, provider === "MOCK" ? "PARTNER" : "OWN_KEYS", await seal(), deps.livemode, s.actor.userId, now]);
  await auditCourier(tx, { storeId: s.storeId, userId: s.actor.userId, action: "courier.connected", accountId: id, after: { provider, ends_with: g.customerId.slice(-4), livemode: deps.livemode }, now });
}

/** The secret for the company's calls to us stays when only the keys change. */
async function openKept(tx: PoolClient, key: Uint8Array, id: string): Promise<string | null> {
  return (await openCredentials(tx, key, id).catch(() => null))?.["webhookSecret"] ?? null;
}

export async function connectCourier(deps: CourierSettingsDeps, s: OwnerStep, body: ConnectCourierBody): Promise<StoreCouriers> {
  const now = assertOwner(deps, s);
  const view = await inSystemTx(deps.pool, (tx) => readView(tx, deps, s.actor, s.storeId));
  const mine = view.accounts.some((a) => a.provider === body.provider);
  if (!mine && !view.can_connect.includes(body.provider)) throw new AppError("FULFILLMENT_UNAVAILABLE", "This courier company can't be connected here yet", { reason: "NOT_SWITCHED_ON" });
  const retry = await hitSharedLimit({ pool: deps.pool }, CONNECT_LIMIT, s.storeId);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a while and try again.", { retry_after_s: retry });
  const g = given(body);
  await assertKeysWork(deps, body.provider, g);
  return inSystemTx(deps.pool, async (tx) => {
    await save(tx, deps, s, body.provider, g, now);
    return readView(tx, deps, s.actor, s.storeId);
  });
}

/** "Check again" after the owner fixed the account at the courier company (EC-260). */
export async function recheckCourier(deps: CourierSettingsDeps, s: OwnerStep, accountId: string): Promise<StoreCouriers> {
  const now = assertOwner(deps, s);
  const retry = await hitSharedLimit({ pool: deps.pool }, CHECK_LIMIT, s.storeId);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Wait a while and try again.", { retry_after_s: retry });
  const adapter = await inSystemTx(deps.pool, async (tx) => {
    await placeOf(tx, s.actor, s.storeId);
    const live = await tx.query("SELECT 1 FROM courier_accounts WHERE id = $1 AND store_id = $2 AND status <> 'DISCONNECTED'", [accountId, s.storeId]);
    if (!live.rowCount) throw new AppError("NOT_FOUND", "Courier account not found");
    return openCourier(tx, deps.access, { accountId, storeId: s.storeId, use: "TRACK" });
  });
  const answer = adapter ? await checkCourier(adapter) : "REFUSED";
  if (answer === "NO_ANSWER") throw new AppError("PROVIDER_UNAVAILABLE", "The courier company didn't answer. Try again in a few minutes.");
  return inSystemTx(deps.pool, async (tx) => {
    const done = await tx.query("UPDATE courier_accounts SET status = $3, checked_at = $4, version = version + 1 WHERE id = $1 AND store_id = $2 AND status <> 'DISCONNECTED'",
      [accountId, s.storeId, answer === "GOOD" ? "ACTIVE" : "SUSPENDED", now]);
    if (done.rowCount) await auditCourier(tx, { storeId: s.storeId, userId: s.actor.userId, action: "courier.checked", accountId, after: { answer }, now });
    return readView(tx, deps, s.actor, s.storeId);
  });
}

/** Offers and bookings stop at once. Keys are erased now, or as soon as the deliveries on the road have ended (EC-260):
 *  without them nobody could see or call off a courier who already has the food. */
export async function disconnectCourier(deps: CourierSettingsDeps, s: OwnerStep, accountId: string): Promise<StoreCouriers> {
  const now = assertOwner(deps, s);
  return inSystemTx(deps.pool, async (tx) => {
    await placeOf(tx, s.actor, s.storeId);
    const a = (await tx.query<{ status: string; credentials_id: string | null }>(
      "SELECT status, credentials_id FROM courier_accounts WHERE id = $1 AND store_id = $2 FOR UPDATE", [accountId, s.storeId])).rows[0];
    if (!a) throw new AppError("NOT_FOUND", "Courier account not found");
    if (a.status !== "DISCONNECTED") {
      await tx.query("UPDATE courier_accounts SET status = 'DISCONNECTED', checked_at = $2, version = version + 1 WHERE id = $1", [accountId, now]);
      const busy = await tx.query(`SELECT 1 FROM deliveries d WHERE d.courier_account_id = $1 AND ${ON_THE_ROAD} AND d.created_at > $2 LIMIT 1`, [accountId, new Date(now.getTime() - ON_THE_ROAD_MS)]);
      if (!busy.rowCount && a.credentials_id) await revokeCredentials(tx, a.credentials_id, now);
      await auditCourier(tx, { storeId: s.storeId, userId: s.actor.userId, action: "courier.disconnected", accountId, after: { keys: busy.rowCount ? "kept until deliveries end" : "erased" }, now });
    }
    return readView(tx, deps, s.actor, s.storeId);
  });
}

/** Every minute: a disconnected account whose last delivery ended loses its keys. */
export async function eraseIdleCourierKeys(deps: { readonly pool: Pool; readonly clock: Clock }): Promise<number> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string; store_id: string; credentials_id: string }>(
      `SELECT a.id, a.store_id, a.credentials_id FROM courier_accounts a JOIN provider_credentials c ON c.id = a.credentials_id AND c.revoked_at IS NULL
       WHERE a.status = 'DISCONNECTED' AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.courier_account_id = a.id AND ${ON_THE_ROAD} AND d.created_at > $1)
       ORDER BY a.id LIMIT 50 FOR UPDATE OF a SKIP LOCKED`, [new Date(now.getTime() - ON_THE_ROAD_MS)]);
    for (const r of rows) {
      await revokeCredentials(tx, r.credentials_id, now);
      await auditCourier(tx, { storeId: r.store_id, userId: null, action: "courier.keys_erased", accountId: r.id, after: {}, now });
    }
    return rows.length;
  });
}
