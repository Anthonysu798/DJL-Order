// The signed-in customer's saved addresses (07 UX-008). Street lines are encrypted at rest and shown only to their owner
// on our own page; assistants get label, city and postal prefix (06 §7, listSavedAddresses). Removing archives the row.
import { AppError, type AccountAddress, type AddAddressBody } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { cleanAddressText, MINUTE_MS } from "@maple/domain";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { decryptPii, encryptPii } from "../pii/index.ts";
import { cleanAddress, placeAddress, type PlacedAddress } from "./placeAddress.ts";

export const MAX_SAVED_ADDRESSES = 20;
/** Every attempt costs a geocode. */
export const ADDRESS_BOOK_LIMIT: SharedLimit = { name: "account.address", max: 15, windowMs: 10 * MINUTE_MS };

/** Returns the new id, or null when the book is full. */
export async function saveAddress(deps: Pick<CommerceDeps, "pool" | "clock" | "piiKey">, userId: string, p: PlacedAddress & { readonly label: string | null }): Promise<string | null> {
  const now = deps.clock.now();
  const id = uuidv7(now.getTime());
  const { address: d } = p;
  const res = await withActor(deps.pool, customerDbContext({ kind: "user", userId }), (tx) => tx.query(
    `INSERT INTO addresses (id, user_id, line1_enc, line2_enc, city, province, postal_code, location, geocode_quality, dropoff_notes_enc, created_at, label, is_default)
     SELECT $1, $2, $3, $4, $5, $6, $7, ST_SetSRID(ST_MakePoint($9::float8, $8::float8), 4326)::geography, $10, $11, $12, $14,
       NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = $2 AND is_default AND archived_at IS NULL)
     WHERE (SELECT count(*) FROM addresses WHERE user_id = $2 AND archived_at IS NULL) < $13`, // a full book is not grown
    [id, userId, encryptPii(deps.piiKey, d.line1), d.line2 ? encryptPii(deps.piiKey, d.line2) : null, d.city, d.province,
      d.postal_code, d.lat, d.lng, p.quality, d.notes ? encryptPii(deps.piiKey, d.notes) : null, now, MAX_SAVED_ADDRESSES, p.label]));
  return res.rowCount === 1 ? id : null;
}

interface Row { id: string; label: string | null; line1_enc: Buffer; line2_enc: Buffer | null; city: string; province: string; postal_code: string; dropoff_notes_enc: Buffer | null; is_default: boolean }

export async function listAddressBook(deps: Pick<CommerceDeps, "pool" | "piiKey">, userId: string): Promise<AccountAddress[]> {
  // One unreadable row (sealed under a lost key) must not hide the rest of the book.
  const open = (v: Buffer | null) => {
    try {
      return v ? decryptPii(deps.piiKey, v) : null;
    } catch {
      return null;
    }
  };
  const { rows } = await withActor(deps.pool, customerDbContext({ kind: "user", userId }), (tx) => tx.query<Row>(
    `SELECT id, label, line1_enc, line2_enc, city, province, postal_code, dropoff_notes_enc, is_default FROM addresses
      WHERE user_id = $1 AND archived_at IS NULL ORDER BY is_default DESC, created_at DESC LIMIT $2`, [userId, MAX_SAVED_ADDRESSES]));
  return rows.map((r) => ({
    address_id: r.id, label: r.label, line1: open(r.line1_enc), line2: open(r.line2_enc), city: r.city, province: r.province,
    postal_code: r.postal_code, notes: open(r.dropoff_notes_enc), is_default: r.is_default,
  }));
}

/** Cleans, limits and geocodes: the same checks for a new address and an edited one. */
async function checkedAddress(deps: CommerceDeps, userId: string, body: AddAddressBody): Promise<PlacedAddress & { readonly label: string | null }> {
  const geocode = deps.fulfillment?.geocodeAddress;
  if (!geocode) throw new AppError("FULFILLMENT_UNAVAILABLE", "Addresses can't be checked right now", { reason: "NO_GEOCODER" });
  const clean = await cleanAddress(body);
  const retry = await hitSharedLimit({ pool: deps.pool }, ADDRESS_BOOK_LIMIT, `user:${userId}`);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many address attempts. Wait a few minutes and try again.", { retry_after_s: retry });
  return { ...(await placeAddress(geocode, clean)), label: cleanAddressText(body.label, 40) };
}

export async function addToAddressBook(deps: CommerceDeps, userId: string, body: AddAddressBody): Promise<{ address_id: string }> {
  const id = await saveAddress(deps, userId, await checkedAddress(deps, userId, body));
  if (!id) throw new AppError("VALIDATION_FAILED", "Your address book is full. Remove one first.", { field: "limit", max: MAX_SAVED_ADDRESSES });
  return { address_id: id };
}

const notFound = () => new AppError("NOT_FOUND", "Address not found");

/** Same id, so an assistant that knows "Home" keeps working. Orders and quotes hold their own copy and don't change. */
export async function editAddress(deps: CommerceDeps, userId: string, addressId: string, body: AddAddressBody): Promise<{ address_id: string }> {
  const ctx = customerDbContext({ kind: "user", userId });
  const mine = await withActor(deps.pool, ctx, (tx) => tx.query("SELECT 1 FROM addresses WHERE id = $1 AND user_id = $2 AND archived_at IS NULL", [addressId, userId]));
  if (mine.rowCount !== 1) throw notFound(); // before any paid lookup
  const { address: d, quality, label } = await checkedAddress(deps, userId, body);
  const res = await withActor(deps.pool, ctx, (tx) => tx.query(
    `UPDATE addresses SET line1_enc = $3, line2_enc = $4, city = $5, province = $6, postal_code = $7,
       location = ST_SetSRID(ST_MakePoint($9::float8, $8::float8), 4326)::geography, geocode_quality = $10, dropoff_notes_enc = $11, label = $12, place_id = NULL
     WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`,
    [addressId, userId, encryptPii(deps.piiKey, d.line1), d.line2 ? encryptPii(deps.piiKey, d.line2) : null, d.city, d.province, d.postal_code, d.lat, d.lng,
      quality, d.notes ? encryptPii(deps.piiKey, d.notes) : null, label]));
  if (res.rowCount !== 1) throw notFound();
  return { address_id: addressId };
}

export async function makeDefaultAddress(deps: Pick<CommerceDeps, "pool">, userId: string, addressId: string): Promise<void> {
  await withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    // Lock the book in one order, so two tabs can't both set a default.
    const { rows } = await tx.query<{ id: string }>("SELECT id FROM addresses WHERE user_id = $1 AND archived_at IS NULL ORDER BY id FOR UPDATE", [userId]);
    if (!rows.some((r) => r.id === addressId)) throw notFound();
    await tx.query("UPDATE addresses SET is_default = false WHERE user_id = $1 AND is_default AND id <> $2", [userId, addressId]);
    await tx.query("UPDATE addresses SET is_default = true WHERE id = $1 AND user_id = $2 AND NOT is_default", [addressId, userId]);
  });
}

/** Archiving twice, or someone else's address, is NOT_FOUND. */
export async function removeFromAddressBook(deps: Pick<CommerceDeps, "pool" | "clock">, userId: string, addressId: string): Promise<void> {
  const res = await withActor(deps.pool, customerDbContext({ kind: "user", userId }), (tx) => tx.query(
    "UPDATE addresses SET archived_at = $3 WHERE id = $1 AND user_id = $2 AND archived_at IS NULL", [addressId, userId, deps.clock.now()]));
  if (res.rowCount !== 1) throw notFound();
}
