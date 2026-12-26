// "Connect Deliverect" (02 §10.5). It starts on their side: the restaurant opens its own Deliverect account, adds DJL Order
// as a channel and presses Register, and Deliverect tells us. So that nobody can attach an account to somebody else's
// restaurant, the owner first gets a code here, good once and for a day, and enters it there as the "External location ID".
// Only that code ties a channel link to a restaurant; a message without a good one changes nothing.
// Docs: https://developers.deliverect.com/v3.0-ordering-experience/reference/channel_register · docs/how-to-onboard-a-channel
import { AppError, type DeliverectCode } from "@maple/contracts";
import type { Capability, DeliverectEvent } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import type { Logger } from "@maple/observability";
import { randomInt, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { capabilityEnabled, type MerchantActor } from "../access/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditPos, CONNECTION_COLUMNS, dropPending, endPosPause, lockConnection, type ConnectionRow } from "./connectionRows.ts";
import { endAccess } from "./endAccess.ts";
import { linkOfStore, ownStore, requireRecentOwner } from "./ownStore.ts";
import type { PosLinkDeps } from "./posDeps.ts";
import { forgetMenus } from "./pushedMenu.ts";
import { stateHash } from "./startSquareLink.ts";

export interface DeliverectLinkDeps extends Pick<PosLinkDeps, "pool" | "clock"> {
  readonly logger: Logger;
  readonly capabilities: ReadonlySet<Capability>;
  /** No signing secret of our own, so a message proves nothing: only restaurants made for testing (`review_only`) may link. */
  readonly testStoresOnly: boolean;
}
export type DeliverectRegistration = Extract<DeliverectEvent, { kind: "REGISTER" }>;

const CODE_TTL_MS = 24 * 3_600_000;
const MAX_CODES_A_DAY = 20;
/** No 0/O, 1/I/L, U: a person may have to type it. 16 of 30 letters are 78 bits. */
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const group = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
/** Spaces, small letters or a missing dash don't matter. */
const plain = (code: string): string => code.toUpperCase().replace(/[^0-9A-Z]/g, "");

const isTestStore = async (tx: PoolClient, storeId: string): Promise<boolean> => ((await tx.query("SELECT 1 FROM stores WHERE id = $1 AND review_only", [storeId])).rowCount ?? 0) > 0;

export async function startDeliverectLink(deps: DeliverectLinkDeps, actor: MerchantActor, storeId: string, recentAuthAt: Date | null): Promise<DeliverectCode> {
  const now = deps.clock.now();
  requireRecentOwner(actor, storeId, recentAuthAt, now);
  const code = `DJL-${group()}-${group()}-${group()}-${group()}`;
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
  await inSystemTx(deps.pool, async (tx) => {
    await ownStore(tx, actor, storeId, { lock: true, needs: "DELIVERECT" });
    if (deps.testStoresOnly && !await isTestStore(tx, storeId)) throw new AppError("PROVIDER_UNAVAILABLE", "This till can't be connected right now", { reason: "NOT_SET_UP" });
    const link = await linkOfStore(tx, storeId);
    if (link && link.status !== "PENDING") throw new AppError("INVALID_TRANSITION", "This restaurant is already connected to a till", { reason: "ALREADY_LINKED" });
    const made = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM provider_connect_states WHERE store_id = $1 AND provider = 'DELIVERECT' AND expires_at > $2", [storeId, now]);
    if ((made.rows[0]?.n ?? 0) >= MAX_CODES_A_DAY) throw new AppError("RATE_LIMITED", "Too many attempts. Try again tomorrow.");
    // Only the newest code works, so an old one in an email or a screenshot is worth nothing.
    await tx.query("UPDATE provider_connect_states SET used_at = $2 WHERE store_id = $1 AND provider = 'DELIVERECT' AND used_at IS NULL", [storeId, now]);
    await tx.query("INSERT INTO provider_connect_states (state_hash, store_id, user_id, provider, expires_at) VALUES ($1, $2, $3, 'DELIVERECT', $4)", [stateHash(plain(code)), storeId, actor.userId, expiresAt]);
  });
  return { code, expires_at: expiresAt.toISOString() };
}

/** Thrown inside the transaction so a refused registration leaves the code unused. */
class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };

const byLink = async (tx: PoolClient, linkId: string): Promise<ConnectionRow | null> =>
  (await tx.query<ConnectionRow>(`SELECT ${CONNECTION_COLUMNS} FROM pos_connections c WHERE c.provider = 'DELIVERECT' AND c.external_location_id = $1`, [linkId])).rows[0] ?? null;

/** Whose code is this? Uses it up. The person who made it must still own that restaurant, and the switch must be on. */
async function takeCode(deps: DeliverectLinkDeps, tx: PoolClient, code: string, now: Date): Promise<{ storeId: string; userId: string } | null> {
  const s = (await tx.query<{ store_id: string; user_id: string }>(
    "UPDATE provider_connect_states SET used_at = $2 WHERE state_hash = $1 AND provider = 'DELIVERECT' AND used_at IS NULL AND expires_at > $2 RETURNING store_id, user_id", [stateHash(plain(code)), now])).rows[0];
  if (!s) return null;
  const store = (await tx.query<{ province: string; city: string; owner: boolean }>(
    `SELECT s.province, s.city, EXISTS (SELECT 1 FROM merchant_members m WHERE m.merchant_id = s.merchant_id AND m.user_id = $2 AND m.role = 'OWNER' AND m.revoked_at IS NULL AND (m.store_ids IS NULL OR s.id = ANY (m.store_ids))) AS owner
     FROM stores s WHERE s.id = $1 FOR UPDATE OF s`, [s.store_id, s.user_id])).rows[0];
  if (!store?.owner) return refuse("NOT_OWNER");
  if (deps.testStoresOnly && !await isTestStore(tx, s.store_id)) return refuse("NO_SIGNING_SECRET");
  if (!await capabilityEnabled(tx, "pos.deliverect", { storeId: s.store_id, province: store.province, city: store.city })) return refuse("SWITCHED_OFF");
  return { storeId: s.store_id, userId: s.user_id };
}

async function attach(deps: DeliverectLinkDeps, tx: PoolClient, e: DeliverectRegistration, who: { storeId: string; userId: string }, known: ConnectionRow | null, now: Date): Promise<void> {
  const before = await linkOfStore(tx, who.storeId);
  if (before && before.status !== "PENDING") return refuse("STORE_ALREADY_LINKED");
  if (before) await dropPending(tx, before, now);
  // Every restaurant shares our one pair of keys, so there is none to keep; the reference still tells two links apart.
  const ref = `deliverect:${randomUUID()}`;
  let id = known?.id;
  if (known && known.store_id === who.storeId) {
    await tx.query("UPDATE pos_connections SET external_merchant_id = $2, credentials_secret_ref = $3, status = 'PENDING', last_catalog_sync_at = NULL, last_error = NULL, created_at = $4 WHERE id = $1", [known.id, e.locationId, ref, now]);
  } else {
    if (known) await tx.query("UPDATE pos_connections SET external_location_id = external_location_id || '#' || id::text WHERE id = $1", [known.id]);
    id = uuidv7(now.getTime());
    await tx.query(
      `INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status, created_at) VALUES ($1, $2, 'DELIVERECT', $3, $4, $5, '{}', $6, 'PENDING', $7)`,
      [id, who.storeId, e.locationId, e.linkId, ref, [...deps.capabilities], now]);
  }
  // What the link sent before belongs to whoever had it then: this restaurant starts without a menu (RT-040).
  if (!known || known.store_id !== who.storeId) await forgetMenus(tx, e.linkId);
  await auditPos(tx, { action: "pos.authorized", storeId: who.storeId, userId: who.userId, connectionId: id ?? "", after: { provider: "DELIVERECT", location: e.linkId }, now });
}

/** "Register" was pressed. True: answer with our addresses. */
async function register(deps: DeliverectLinkDeps, e: DeliverectRegistration): Promise<boolean> {
  const now = deps.clock.now();
  try {
    return await inSystemTx(deps.pool, async (tx) => {
      const who = await takeCode(deps, tx, e.code, now);
      const known = await byLink(tx, e.linkId);
      const linked = known !== null && known.status !== "REVOKED";
      if (!who) return linked && known.external_merchant_id === e.locationId && (!deps.testStoresOnly || await isTestStore(tx, known.store_id)); // pressed again on a link we have
      if (linked && known.store_id !== who.storeId) return refuse("LINK_TAKEN");
      if (!linked) await attach(deps, tx, e, who, known, now);
      return true;
    });
  } catch (error) {
    const why = error instanceof Refused ? error.message : (error as { code?: string }).code === "23505" ? "RACE" : null;
    if (!why) throw error;
    deps.logger.warn("pos.registration_refused", { provider: "DELIVERECT", why });
    return false;
  }
}

/** Is this link one of ours, and may it be believed? `ended`: also one that is over, whose orders may still have news. For
 *  anything else the switch must be on: it is what stops a link when the secret every restaurant shares gets out (RT-040). */
export async function knowsDeliverectLink(deps: Pick<DeliverectLinkDeps, "pool" | "testStoresOnly">, linkId: string, ended = false): Promise<boolean> {
  const s = (await deps.pool.query<{ id: string; province: string; city: string }>(
    "SELECT s.id, s.province, s.city FROM pos_connections c JOIN stores s ON s.id = c.store_id WHERE c.provider = 'DELIVERECT' AND c.external_location_id = $1 AND ($2 OR c.status <> 'REVOKED') AND (NOT $3 OR s.review_only)", [linkId, ended, deps.testStoresOnly])).rows[0];
  return s !== undefined && (ended || await capabilityEnabled(deps.pool, "pos.deliverect", { storeId: s.id, province: s.province, city: s.city }));
}

/** "Active": the restaurant switched the channel on there, so orders may go. */
async function activate(deps: DeliverectLinkDeps, linkId: string): Promise<boolean> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const found = await byLink(tx, linkId);
    const c = found && await lockConnection(tx, found.id);
    if (!c || c.status === "REVOKED") return false;
    if (c.status !== "PENDING") return true;
    await tx.query("UPDATE pos_connections SET status = 'ACTIVE', last_catalog_sync_at = NULL, last_error = NULL WHERE id = $1", [c.id]);
    await tx.query("UPDATE stores SET order_source = 'POS', version = version + 1 WHERE id = $1", [c.store_id]);
    await endPosPause(tx, c.store_id);
    await auditPos(tx, { action: "pos.connected", storeId: c.store_id, userId: null, connectionId: c.id, after: { provider: "DELIVERECT", location: linkId }, now });
    return true;
  });
}

/** "Inactive" said twice: the link is over already, and that is a yes. */
const linkIsUp = async (deps: Pick<DeliverectLinkDeps, "pool">, linkId: string): Promise<boolean> =>
  ((await deps.pool.query("SELECT 1 FROM pos_connections WHERE provider = 'DELIVERECT' AND external_location_id = $1 AND status <> 'REVOKED'", [linkId])).rowCount ?? 0) > 0;

/** False: we don't know this link, or its code is wrong, used or late. The same answer for all of them. */
export async function registerDeliverect(deps: DeliverectLinkDeps, e: DeliverectRegistration): Promise<boolean> {
  if (e.status === "register") return register(deps, e);
  if (!await knowsDeliverectLink(deps, e.linkId)) return e.status === "inactive" && await knowsDeliverectLink(deps, e.linkId, true) && !await linkIsUp(deps, e.linkId);
  if (e.status === "active") return activate(deps, e.linkId);
  const c = await inSystemTx(deps.pool, (tx) => byLink(tx, e.linkId));
  if (!c) return false;
  await endAccess(deps, c.id, c.credentials_secret_ref); // the restaurant left on their side: paused and told, as with Square
  return true;
}
