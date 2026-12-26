// The courier company's calls to us (05 §4.6). Each account has its own address and its own secret, so one restaurant's
// secret proves nothing about another's deliveries. A call is only a nudge: we keep ids, never apply the status in it, and
// the worker reads the delivery again. DoorDash doesn't sign the body at all, which makes that rule more than caution.
import { createHash, randomBytes } from "node:crypto";
import type { CourierWebhookHeaders, CourierWebhookRefusal, VerifyCourierWebhook } from "@maple/adapters";
import { AppError, type CourierUpdatesSet } from "@maple/contracts";
import type { Pool, PoolClient } from "pg";
import { openCredentials, rotateCredentials } from "../credentials/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditCourier } from "./courierRows.ts";
import { assertOwner, placeOf, readView, type CourierSettingsDeps, type OwnerStep } from "./courierSettings.ts";

type Company = "UBER_DIRECT" | "DOORDASH_DRIVE";
interface Account { id: string; store_id: string; provider: Company | "MOCK"; external_customer_id: string; external_store_id: string | null; livemode: boolean; credentials_id: string | null; status: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const readAccount = async (tx: PoolClient, id: string, lock = ""): Promise<Account | null> => (UUID.test(id) ? (await tx.query<Account>(
  `SELECT id, store_id, provider, external_customer_id, external_store_id, livemode, credentials_id, status FROM courier_accounts WHERE id = $1 ${lock}`, [id])).rows[0] ?? null : null);

/** Uber Direct: keeps the signing key the owner copied from Uber. DoorDash: makes the password the owner pastes there; it is
 *  shown in this one answer and never again (asking again makes a new one). */
export async function setCourierUpdates(deps: CourierSettingsDeps, s: OwnerStep, accountId: string, signingKey: string | undefined): Promise<CourierUpdatesSet> {
  const now = assertOwner(deps, s);
  const { key } = deps.access;
  return inSystemTx(deps.pool, async (tx) => {
    await placeOf(tx, s.actor, s.storeId);
    const a = await readAccount(tx, accountId, "FOR UPDATE");
    if (!a || a.store_id !== s.storeId || a.status === "DISCONNECTED") throw new AppError("NOT_FOUND", "Courier account not found");
    if (!key || !a.credentials_id || a.provider === "MOCK") throw new AppError("INVALID_TRANSITION", "This account has no live updates");
    if (a.provider === "UBER_DIRECT" && !signingKey) throw new AppError("VALIDATION_FAILED", "Paste the signing key from Uber", { fields: [{ path: "signing_key", code: "required" }] });
    const password = a.provider === "DOORDASH_DRIVE" ? `Basic ${Buffer.from(`djl-order:${randomBytes(32).toString("base64url")}`).toString("base64")}` : null;
    const secret = await openCredentials(tx, key, a.credentials_id, { storeId: a.store_id, provider: a.provider });
    if (!secret) throw new AppError("INVALID_TRANSITION", "Enter the account's keys again first");
    await rotateCredentials(tx, key, a.credentials_id, { ...secret, webhookSecret: password ?? signingKey ?? "" }, null, now);
    await auditCourier(tx, { storeId: s.storeId, userId: s.actor.userId, action: "courier.updates_set", accountId, after: { provider: a.provider }, now });
    return { couriers: await readView(tx, deps, s.actor, s.storeId), password };
  });
}

export interface CourierWebhookDeps {
  /** app_system pool. */
  readonly pool: Pool;
  readonly clock: CourierSettingsDeps["clock"];
  readonly key: Uint8Array | null;
  readonly verify: Readonly<Record<Company, VerifyCourierWebhook>>;
}
export type CourierWebhookAnswer = "RECORDED" | "DUPLICATE" | "UNKNOWN_ACCOUNT" | "OTHER_ACCOUNT" | "TOO_MANY" | CourierWebhookRefusal;

/** Genuine calls come a few times per delivery; many more are somebody with the secret, or a loop. */
const CALL_LIMIT: SharedLimit = { name: "courier.webhook", max: 240, windowMs: 60_000 };
/** Several events of one delivery in the same few seconds become one read, made after the last of them could arrive. */
const SETTLE_MS = 5_000;

async function openWebhook(deps: CourierWebhookDeps, accountId: string): Promise<{ a: Account & { provider: Company }; secret: string } | null> {
  return inSystemTx(deps.pool, async (tx) => {
    const a = await readAccount(tx, accountId);
    if (!a || !a.credentials_id || !deps.key || a.provider === "MOCK") return null;
    const kept = await openCredentials(tx, deps.key, a.credentials_id, { storeId: a.store_id, provider: a.provider }).catch(() => null);
    const secret = kept?.["webhookSecret"];
    return secret ? { a: { ...a, provider: a.provider }, secret } : null;
  });
}

/** `raw` is the body exactly as it came. */
export async function recordCourierWebhook(deps: CourierWebhookDeps, accountId: string, raw: string, headers: CourierWebhookHeaders): Promise<CourierWebhookAnswer> {
  const now = deps.clock.now();
  const known = await openWebhook(deps, accountId);
  if (!known) return "UNKNOWN_ACCOUNT";
  const { a } = known;
  const checked = deps.verify[a.provider](raw, headers, known.secret, now);
  if (!checked.ok) return checked.reason;
  const e = checked.event;
  // Uber always names its customer. DoorDash names a business only when the account uses store ids.
  const customerOk = a.provider === "UBER_DIRECT" ? e.externalCustomerId === a.external_customer_id : !a.external_store_id || e.externalCustomerId === a.external_customer_id;
  if (!customerOk || (e.livemode !== null && e.livemode !== a.livemode)) return "OTHER_ACCOUNT";
  if (await hitSharedLimit({ pool: deps.pool }, CALL_LIMIT, a.id) !== null) return "TOO_MANY";
  return inSystemTx(deps.pool, async (tx) => {
    const facts = { external_id: e.externalId?.slice(0, 200) ?? null, provider_delivery_id: e.providerDeliveryId?.slice(0, 200) ?? null };
    const fresh = await tx.query(
      `INSERT INTO inbound_webhooks (provider, provider_event_id, account_ref, received_at, signature_valid, payload_sha256, payload)
       VALUES ($1, $2, $3, $4, true, $5, $6) ON CONFLICT (provider, provider_event_id) DO NOTHING`,
      [a.provider.toLowerCase(), `${a.id}:${e.eventId}`, a.id, now, createHash("sha256").update(raw, "utf8").digest(), JSON.stringify({ ...facts, livemode: e.livemode, says: e.status })]);
    if (!fresh.rowCount) return "DUPLICATE";
    const window = Math.floor(now.getTime() / SETTLE_MS);
    const about = createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 24);
    await enqueueEffect(tx, {
      topic: "delivery.refresh", aggregateId: a.id, effectKey: `courier-refresh:${a.id}:${about}:${window}`,
      payload: { account_id: a.id, ...facts }, availableAt: new Date((window + 1) * SETTLE_MS),
    });
    return "RECORDED";
  });
}
