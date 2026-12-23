// driver.notify (05 §5): texts a driver their link, or that a delivery is no longer theirs. The link's secret is derived
// here and compared with the stored hash first: after a reassignment or a cancellation the old text is not sent.
import { LOCALE_URL_PREFIX } from "@maple/contracts";
import { sendOne, type NotificationLocale, type NotifyDeps } from "../notifications/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { decryptPii } from "../pii/index.ts";
import { driverToken, driverTokenHash } from "./driverToken.ts";

interface Row { order_id: string; status: string; hash: Buffer | null; driver_id: string; phone_enc: Buffer; locale: NotificationLocale; code: string; store: string }

async function loadRow(deps: NotifyDeps, deliveryId: string, driverId: string | null): Promise<Row | undefined> {
  const { rows } = await deps.pool.query<Row>(
    `SELECT d.order_id, d.status, d.driver_token_hash AS hash, w.id AS driver_id, w.phone_e164_enc AS phone_enc, w.locale, o.short_code AS code, s.name AS store
       FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN stores s ON s.id = o.store_id
       JOIN store_drivers w ON w.store_id = o.store_id AND w.id = COALESCE($2::uuid, d.driver_id) WHERE d.id = $1`, [deliveryId, driverId]);
  return rows[0];
}

export async function sendDriverText(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const deliveryId = String(row.payload["delivery_id"]);
  const link = row.payload["kind"] === "LINK";
  const r = await loadRow(deps, deliveryId, link ? null : String(row.payload["driver_id"]));
  if (!r) return { kind: "DEAD", error: "delivery or driver not found" };
  const token = link ? driverToken(deps.tokenPepper, deliveryId, String(row.payload["assignment_id"])) : "";
  if (link && (r.status !== "ASSIGNED" || !r.hash?.equals(driverTokenHash(token)))) return { kind: "DONE" }; // reassigned, picked up or canceled meanwhile
  if (link) {
    // The restaurant is carrying it now, so "no courier" is answered (05 §4.3).
    await inSystemTx(deps.pool, (tx) => tx.query(
      `UPDATE order_exceptions SET status = 'RESOLVED', resolved_at = $2, resolved_by_kind = 'SYSTEM', resolution_code = 'SELF_DELIVERED', version = version + 1
        WHERE order_id = $1 AND type = 'DELIVERY_NO_COURIER' AND status <> 'RESOLVED'`, [r.order_id, deps.clock.now()]));
  }
  if (!deps.sender.supports("SMS")) return { kind: "DEAD", error: "text messages are not configured" };
  const template = link ? "driver.link" : "driver.off";
  const text = deps.render("MERCHANT", template, r.locale, "SMS",
    { store: r.store, code: r.code, link: `${deps.webOrigin}/${LOCALE_URL_PREFIX[r.locale]}/d#t=${token}` });
  if (!text) return { kind: "DEAD", error: "no text for this language" };
  const sent = await sendOne(deps, { key: `${row.effectKey}:SMS`, channel: "SMS", to: decryptPii(deps.piiKey, r.phone_enc), ...text },
    { kind: "DRIVER", id: r.driver_id, template, locale: r.locale, orderId: r.order_id });
  return sent ?? { kind: "DONE" };
}
