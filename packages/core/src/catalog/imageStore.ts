// Where dish photos are kept (specs/02 §5.1a, CAT-016). The upload and the menu know only this interface, so photos can
// move from the database to object storage and a CDN (OPS-D05) without either changing. A store is handed a JPEG that
// has already been cleaned; it never sees what the person sent.
import { AppError, menuImagePath } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { ClientBase, Pool } from "pg";

/** Turns what a person sent into a new JPEG, or null when it is not a picture (adapters/photos/cleanPhoto). */
export type ImageCleaner = (bytes: Uint8Array) => Promise<Uint8Array | null>;

/** Room for every dish of a large menu and its replacements; photos off the menu go after a month. */
export const MAX_IMAGES_PER_STORE = 500;

export interface StoredImage {
  readonly storeId: string;
  /** SHA-256 of `jpeg`, lower-case hex: the photo's name. */
  readonly sha256: string;
  readonly jpeg: Uint8Array;
  readonly userId: string;
  readonly now: Date;
}

export interface ImageStore {
  /** Keeps the photo and gives the address a menu item carries. The same photo again is the same address. */
  put(tx: ClientBase, image: StoredImage): Promise<string>;
  /** The store's own photo for its dashboard, on the menu or not; null when it has none by this name. */
  readOwn(tx: ClientBase, storeId: string, sha256: string): Promise<Uint8Array | null>;
  /** A photo on a menu customers can see, or null. Stores that serve photos from elsewhere (a CDN) answer null. */
  readPublic(sha256: string): Promise<Uint8Array | null>;
}

/** Photos as rows of `menu_images` (0067), read back through our own API. */
export function dbImageStore(pool: Pool): ImageStore {
  return {
    async put(tx, image) {
      const { rows } = await tx.query<{ n: number; has: boolean }>(
        "SELECT count(*)::int AS n, coalesce(bool_or(sha256 = $2), false) AS has FROM menu_images WHERE store_id = $1", [image.storeId, image.sha256]);
      if (!rows[0]?.has && (rows[0]?.n ?? 0) >= MAX_IMAGES_PER_STORE) {
        throw new AppError("VALIDATION_FAILED", "This restaurant has too many stored photos", { field: "photo", reason: "TOO_MANY_PHOTOS" });
      }
      // Sent again, it counts as new: the sweep must not take a photo between its upload and the item's Save.
      await tx.query(
        `INSERT INTO menu_images (store_id, sha256, jpeg, created_by, created_at) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (store_id, sha256) DO UPDATE SET created_at = EXCLUDED.created_at`,
        [image.storeId, image.sha256, Buffer.from(image.jpeg), image.userId, image.now]);
      return menuImagePath(image.sha256);
    },
    async readOwn(tx, storeId, sha256) {
      const { rows } = await tx.query<{ jpeg: Buffer }>("SELECT jpeg FROM menu_images WHERE store_id = $1 AND sha256 = $2", [storeId, sha256]);
      return rows[0]?.jpeg ?? null;
    },
    async readPublic(sha256) {
      const { rows } = await withActor(pool, { kind: "anonymous" }, (tx) => tx.query<{ jpeg: Buffer | null }>("SELECT menu_image($1) AS jpeg", [sha256]));
      return rows[0]?.jpeg ?? null;
    },
  };
}

/** Every photo path of ours on these items must be one this store uploaded: not another restaurant's, not a made-up
 * name (CAT-016). Runs inside the transaction that writes the menu version. */
export async function assertOwnPhotos(tx: ClientBase, versionId: string, hashes: readonly string[]): Promise<void> {
  const wanted = [...new Set(hashes)];
  if (wanted.length === 0) return;
  const { rows } = await tx.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM menu_images i JOIN menu_versions v ON v.store_id = i.store_id WHERE v.id = $1 AND i.sha256 = ANY($2::text[])", [versionId, wanted]);
  if (rows[0]?.n !== wanted.length) throw new AppError("VALIDATION_FAILED", "That photo isn't one this restaurant uploaded", { field: "image_url", reason: "UNKNOWN_PHOTO" });
}
