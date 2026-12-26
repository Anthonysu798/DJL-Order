// POST /v1/merchant/stores/{id}/menu/images (specs/02 §5.1a, §12, CAT-016, MANAGER+): a dish photo. Who may upload and
// how often is decided before the file is read; what is kept is a new, smaller JPEG without camera or location data
// (SEC-073). Nothing about the file goes to logs. The photo joins the menu only when the item is saved and published.
import { AppError, type MenuImageUploadResponse } from "@maple/contracts";
import { createHash } from "node:crypto";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { dbImageStore, type ImageCleaner, type ImageStore } from "./imageStore.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

/** The editor sends one photo at a time; twenty a minute is a person working fast, not a script. */
const PER_STORE: SharedLimit = { name: "menu.image", max: 20, windowMs: 60_000 };
/** Decoding a picture is real work on two shared lanes (adapters/photos): all restaurants together stay within them. */
const EVERYONE: SharedLimit = { name: "menu.image-all", max: 60, windowMs: 60_000 };
/** What `menu_images.jpeg` holds (0067). A cleaned photo is far smaller; one that is not is refused, not cut. */
const MAX_STORED_BYTES = 2 * 1024 * 1024;
const SHA256 = /^[0-9a-f]{64}$/;

export interface MenuImageDeps extends CatalogDeps {
  readonly cleanPhoto: ImageCleaner;
  /** Where photos go. Left out, they are rows in the database. */
  readonly images?: ImageStore;
}
type ReadDeps = Pick<MenuImageDeps, "pool" | "clock" | "images">;

const refused = (reason: "NOT_A_PHOTO" | "TOO_DETAILED") => new AppError("VALIDATION_FAILED", "This file can't be used as a photo", { field: "photo", reason });

export async function addMenuImage(
  deps: MenuImageDeps, actor: MerchantActor, input: { readonly storeId: string; readonly read: () => Promise<Uint8Array> },
): Promise<MenuImageUploadResponse> {
  requireRole(actor, input.storeId, "MANAGER"); // before any of the file is read
  // The store is theirs before any work is done for it: someone else's store is a 404 and costs nothing.
  await inStore(deps, actor, input.storeId, "MANAGER", async () => undefined);
  const wait = await hitSharedLimit(deps, PER_STORE, input.storeId) ?? await hitSharedLimit(deps, EVERYONE, "all");
  if (wait !== null) throw new AppError("RATE_LIMITED", "Too many photos at once. Wait a minute and try again.", { retry_after_s: wait });
  const jpeg = await deps.cleanPhoto(await input.read());
  if (!jpeg) throw refused("NOT_A_PHOTO");
  if (jpeg.byteLength > MAX_STORED_BYTES) throw refused("TOO_DETAILED");
  const sha256 = createHash("sha256").update(jpeg).digest("hex");
  const images = deps.images ?? dbImageStore(deps.pool);
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => ({
    image_url: await images.put(tx, { storeId: store.id, sha256, jpeg, userId: actor.userId, now: deps.clock.now() }),
  }));
}

/** GET /v1/merchant/stores/{id}/menu/images/{sha256}.jpg: the store's own photo for its dashboard, also before the menu
 * is published or the restaurant is open. Anyone on the team may look; another restaurant's is NOT_FOUND. */
export async function readOwnMenuImage(deps: ReadDeps, actor: MerchantActor, input: { readonly storeId: string; readonly sha256: string }): Promise<Uint8Array> {
  const images = deps.images ?? dbImageStore(deps.pool);
  const jpeg = await inStore(deps, actor, input.storeId, "STAFF", async (tx, store) => (SHA256.test(input.sha256) ? images.readOwn(tx, store.id, input.sha256) : null));
  if (!jpeg) throw new AppError("NOT_FOUND", "Photo not found");
  return jpeg;
}

/** GET /v1/menu-images/{sha256}.jpg: a photo on a menu customers can see, for anyone, or NOT_FOUND. */
export async function readMenuImage(deps: Pick<MenuImageDeps, "pool" | "images">, sha256: string): Promise<Uint8Array> {
  const jpeg = SHA256.test(sha256) ? await (deps.images ?? dbImageStore(deps.pool)).readPublic(sha256) : null;
  if (!jpeg) throw new AppError("NOT_FOUND", "Photo not found");
  return jpeg;
}

/** Photos that neither the store's draft nor its live menu uses, a month after they were last sent (02 §5.1a). Older
 * versions do not hold a photo: nothing brings them back. Returns how many went. */
export async function sweepMenuImages(deps: CatalogDeps): Promise<number> {
  const before = new Date(deps.clock.now().getTime() - 30 * 86_400_000);
  return (await deps.pool.query(
    `DELETE FROM menu_images i WHERE i.created_at < $1 AND NOT EXISTS (
       SELECT 1 FROM menu_versions v JOIN menu_items m ON m.menu_version_id = v.id
       WHERE v.store_id = i.store_id AND m.image_url = '/v1/menu-images/' || i.sha256 || '.jpg'
         AND (v.status = 'DRAFT' OR v.id = (SELECT s.active_menu_version_id FROM stores s WHERE s.id = i.store_id)))`, [before])).rowCount ?? 0;
}
