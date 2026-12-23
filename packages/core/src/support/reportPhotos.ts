// Photos in a problem report (07 UX-009, SEC-073): the report is sent first, so a photo that fails never loses it. Whose
// order it is and how often they tried is checked before the upload is read; what is kept is a new, small JPEG without
// location or camera data, encrypted. Staff see it on the case for 180 days (10 §8).
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { MINUTE_MS, type Clock } from "@maple/domain";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { allowRoles, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { trackingActor, visibleOrder, type TrackingProof } from "../orders/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { decryptBytes, encryptBytes } from "../pii/index.ts";
import { CASE_ROLES } from "./caseRows.ts";

/** Gives back a clean JPEG, or null when the bytes are not a photo. */
export type PhotoCleaner = (bytes: Uint8Array) => Promise<Uint8Array | null>;
export interface PhotoUpload { readonly orderId: string; readonly caseId: string; readonly key: string; readonly read: () => Promise<Uint8Array> }

const PER_ORDER: SharedLimit = { name: "order.photo", max: 12, windowMs: 60 * MINUTE_MS };
const EVERYONE: SharedLimit = { name: "order.photo-all", max: 60, windowMs: MINUTE_MS };
export const PHOTO_KEEP_MS = 180 * 86_400_000;

/** The request's key decides the id, so the same upload sent twice is one photo. */
function photoId(caseId: string, key: string): string {
  const h = createHash("sha256").update(`${caseId}\u0000${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function addReportPhoto(deps: CommerceDeps, clean: PhotoCleaner, proof: TrackingProof, up: PhotoUpload): Promise<void> {
  const now = deps.clock.now();
  const { actor, lookup } = trackingActor(deps, up.orderId, proof);
  const order = await withActor(deps.pool, customerDbContext(actor), (tx) => visibleOrder(tx, actor, lookup, now));
  const retry = await hitSharedLimit({ pool: deps.pool }, PER_ORDER, order.id) ?? await hitSharedLimit({ pool: deps.pool }, EVERYONE, "all");
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many photos at once. Try again shortly.", { retry_after_s: retry });
  const open = await withActor(deps.pool, customerDbContext(actor), (tx) => tx.query(
    "SELECT 1 FROM order_support_thread($1) WHERE case_id = $2 AND status <> 'CLOSED' AND opened_at > $3::timestamptz - interval '1 hour' LIMIT 1", [order.id, up.caseId, now]));
  if (open.rowCount === 0) throw new AppError("NOT_FOUND", "Report not found"); // before the work of decoding; support_photo_add decides again
  const photo = await clean(await up.read());
  if (!photo) throw new AppError("VALIDATION_FAILED", "This file isn't a photo we can read.", { field: "photo", reason: "NOT_A_PHOTO" });
  const result = await withActor(deps.pool, customerDbContext(actor), async (tx) => (await tx.query<{ r: "OK" | "FULL" | "GONE" }>(
    "SELECT support_photo_add($1, $2, $3, $4, $5) AS r", [photoId(up.caseId, up.key), order.id, up.caseId, encryptBytes(deps.piiKey, photo), now])).rows[0]?.r);
  if (result === "FULL") throw new AppError("VALIDATION_FAILED", "A report can have three photos.", { field: "photo", reason: "TOO_MANY" });
  if (result !== "OK") throw new AppError("NOT_FOUND", "Report not found");
}

export async function photosOf(tx: PoolClient, caseId: string): Promise<string[]> {
  return (await tx.query<{ id: string }>("SELECT id FROM support_photos WHERE case_id = $1 ORDER BY created_at, id", [caseId])).rows.map((r) => r.id);
}

export async function readReportPhoto(deps: AdminDeps & { readonly piiKey: Uint8Array }, actor: AdminActor, caseId: string, id: string): Promise<Buffer> {
  allowRoles(actor, CASE_ROLES);
  const { rows } = await inSystemTx(deps.pool, (tx) => tx.query<{ photo_enc: Buffer }>("SELECT photo_enc FROM support_photos WHERE id = $1 AND case_id = $2", [id, caseId]));
  if (!rows[0]) throw new AppError("NOT_FOUND", "Photo not found");
  return decryptBytes(deps.piiKey, rows[0].photo_enc);
}

/** Worker: 10 §8. */
export async function sweepReportPhotos(deps: { readonly pool: Pool; readonly clock: Clock }): Promise<number> {
  return (await deps.pool.query("DELETE FROM support_photos WHERE created_at < $1", [new Date(deps.clock.now().getTime() - PHOTO_KEEP_MS)])).rowCount ?? 0;
}
