// The till panel: what is linked, when the menu was last read, what needs the owner. And its two small buttons.
import { AppError, type PosLinkView } from "@maple/contracts";
import type { PoolClient } from "pg";
import { capabilityEnabled, requireRole, type MerchantActor } from "../access/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditPos, endPosPause, lockConnection, noteOf, setNote, type PosStatusRow } from "./connectionRows.ts";
import { linkOfStore, ownStore, requireRecentOwner, type OwnStore } from "./ownStore.ts";
import { IS_MENU_OF_LINK } from "./pushedMenu.ts";
import type { PosLinkDeps } from "./posDeps.ts";

type Deps = Pick<PosLinkDeps, "pool" | "clock">;
export interface PosViewDeps extends Deps {
  /** The tills this environment has access to. */
  readonly providers: readonly TillProvider[];
}
type TillProvider = PosLinkView["can_connect"][number];

const STATUS: Readonly<Record<PosStatusRow, NonNullable<PosLinkView["link"]>["status"]>> = { PENDING: "CHOOSE_LOCATION", ACTIVE: "ACTIVE", DEGRADED: "NOT_ANSWERING", REVOKED: "ENDED" };

async function connectable(tx: PoolClient, providers: readonly TillProvider[], s: OwnStore): Promise<TillProvider[]> {
  const open: TillProvider[] = [];
  for (const p of providers) if (await capabilityEnabled(tx, `pos.${p.toLowerCase()}`, { storeId: s.id, province: s.province, city: s.city })) open.push(p);
  return open;
}

/** Until when the newest code still works; null: none is waiting. The code itself can't be shown again, we keep its hash. */
async function openCode(tx: PoolClient, storeId: string, now: Date): Promise<string | null> {
  const { rows } = await tx.query<{ until: Date }>("SELECT expires_at AS until FROM provider_connect_states WHERE store_id = $1 AND provider = 'DELIVERECT' AND used_at IS NULL AND expires_at > $2 ORDER BY expires_at DESC LIMIT 1", [storeId, now]);
  return rows[0]?.until.toISOString() ?? null;
}

export async function getPosLink(deps: PosViewDeps, actor: MerchantActor, storeId: string): Promise<PosLinkView> {
  requireRole(actor, storeId, "MANAGER");
  return inSystemTx(deps.pool, async (tx) => {
    const own = await ownStore(tx, actor, storeId);
    const none = { can_connect: await connectable(tx, deps.providers, own), code_until: await openCode(tx, storeId, deps.clock.now()), link: null };
    const c = await linkOfStore(tx, storeId, true);
    if (!c || (c.provider !== "SQUARE" && c.provider !== "DELIVERECT")) return none;
    const note = noteOf(c.last_error);
    const { rows } = await tx.query<{ source: "DIRECT" | "POS"; live: boolean; review: boolean; sent: boolean; expires: Date | null }>(
      `SELECT s.order_source AS source,
         EXISTS (SELECT 1 FROM menu_items i JOIN external_mappings m ON m.stable_key = i.stable_key AND m.pos_connection_id = $2 WHERE i.menu_version_id = s.active_menu_version_id)
           OR EXISTS (SELECT 1 FROM modifier_groups g JOIN external_mappings m ON m.stable_key = g.stable_key AND m.pos_connection_id = $2 WHERE g.menu_version_id = s.active_menu_version_id) AS live,
         EXISTS (SELECT 1 FROM menu_versions v WHERE v.store_id = s.id AND v.status = 'DRAFT' AND v.source = 'POS_SYNC') AS review,
         EXISTS (SELECT 1 FROM inbound_webhooks w JOIN pos_connections c ON c.id = $2 WHERE ${IS_MENU_OF_LINK}) AS sent,
         (SELECT p.expires_at FROM provider_credentials p WHERE p.id::text = $3) AS expires
       FROM stores s WHERE s.id = $1`, [storeId, c.id, c.credentials_secret_ref]);
    const s = rows[0];
    // Over, and the owner chose the tablet: the page starts from the beginning.
    if (!s || (c.status === "REVOKED" && s.source === "DIRECT")) return none;
    const pushes = c.provider === "DELIVERECT";
    return {
      ...none,
      link: {
        provider: c.provider, status: note.disconnecting ? "ENDING" : pushes && c.status === "PENDING" ? "WAITING" : STATUS[c.status],
        menu: pushes && !s.sent && c.last_catalog_sync_at === null ? "NOT_SENT" : c.last_catalog_sync_at === null ? "READING" : s.review ? "REVIEW" : s.live ? "LIVE" : "NONE",
        synced_at: c.last_catalog_sync_at?.toISOString() ?? null, sync_failed: note.sync_failed === true,
        no_tax: note.no_tax ?? 0, no_price: note.no_price ?? 0, left_out: note.left_out ?? 0, reconnect_by: note.reconnect ? s.expires?.toISOString() ?? null : null,
      },
    };
  });
}

/** Reads the menu again within seconds; at most once a minute, because every read costs Square and us a whole menu. */
const AGAIN_AFTER_MS = 60_000;
export async function askForPosSync(deps: Deps, actor: MerchantActor, storeId: string): Promise<void> {
  requireRole(actor, storeId, "MANAGER");
  await inSystemTx(deps.pool, async (tx) => {
    await ownStore(tx, actor, storeId, { lock: true });
    const c = await linkOfStore(tx, storeId);
    if (!c || c.status === "PENDING") throw new AppError("INVALID_TRANSITION", "No till is connected", { reason: "NOT_LINKED" });
    if (c.last_catalog_sync_at && deps.clock.now().getTime() - c.last_catalog_sync_at.getTime() < AGAIN_AFTER_MS) throw new AppError("RATE_LIMITED", "The menu was just read. Wait a minute.");
    await tx.query("UPDATE pos_connections SET last_catalog_sync_at = NULL WHERE id = $1", [c.id]);
  });
}

/** Back to the tablet only. New orders stop going to the till at once; the permission ends when open orders are through. */
export async function leavePos(deps: Deps, actor: MerchantActor, storeId: string, recentAuthAt: Date | null): Promise<void> {
  const now = deps.clock.now();
  requireRecentOwner(actor, storeId, recentAuthAt, now);
  await inSystemTx(deps.pool, async (tx) => {
    const store = await ownStore(tx, actor, storeId, { lock: true });
    // POS-010: in Quebec sales go through a certified till, so a store that sells can't leave it.
    if (store.province === "QC" && (store.status === "LIVE" || store.status === "PAUSED")) throw new AppError("INVALID_TRANSITION", "In Quebec, orders must go through a certified till", { reason: "QUEBEC_POS" });
    const link = await linkOfStore(tx, storeId, true);
    if (!link) return;
    const c = await lockConnection(tx, link.id);
    if (c && c.status !== "REVOKED") {
      if (c.status === "ACTIVE") await tx.query("UPDATE pos_connections SET status = 'DEGRADED' WHERE id = $1", [c.id]);
      await setNote(tx, c.id, { disconnecting: true });
    }
    await tx.query("UPDATE stores SET order_source = 'DIRECT', version = version + 1 WHERE id = $1", [storeId]);
    await endPosPause(tx, storeId);
    await auditPos(tx, { action: "pos.tablet_only", storeId, userId: actor.userId, connectionId: link.id, after: { order_source: "DIRECT" }, now });
  });
}
