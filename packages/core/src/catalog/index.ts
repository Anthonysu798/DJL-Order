// Public surface of the catalog module: menu drafts, publish, 86 overlay, public menu reads (specs/02).
export type { CatalogDeps, StoreRow } from "./storeScope.ts";
export { mapDbError } from "./storeScope.ts";
export { readMenuContent, writeMenuContent, type WriteOptions } from "./menuRows.ts";
export { contentHash, newStableKey } from "./menuHash.ts";
export { getMenuDraft } from "./getMenuDraft.ts";
export { editMenuDraft } from "./editMenuDraft.ts";
export { importMenuCsv } from "./importMenuCsv.ts";
export { addMenuImage, readMenuImage, readOwnMenuImage, sweepMenuImages, type MenuImageDeps } from "./addMenuImage.ts";
export { dbImageStore, MAX_IMAGES_PER_STORE, type ImageCleaner, type ImageStore, type StoredImage } from "./imageStore.ts";
export { validateMenuDraft } from "./validateMenuDraft.ts";
export { discardMenuDraft } from "./discardMenuDraft.ts";
export { publishMenu, type PublishMenuInput } from "./publishMenu.ts";
export { setItemAvailability } from "./setItemAvailability.ts";
export { listAvailability } from "./listAvailability.ts";
export { readPublicMenu, type ReadPublicMenuInput } from "./readPublicMenu.ts";
export { savePosMenu, type PosMenuResult } from "./savePosMenu.ts";
