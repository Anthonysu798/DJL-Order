// A dish photo a restaurant uploads (specs/02 §5.1a, CAT-016). The file is the raw request body; the answer is where the
// cleaned copy lives. Until photos move to object storage that is a path on our own API, named by the SHA-256 of the
// stored JPEG, so the same picture is one file and its address never changes.
import { z } from "zod";

/** The largest file the upload takes. What is kept is a much smaller JPEG. */
export const MENU_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** What a person may pick. The server decides by the file's first bytes, not by this. */
export const MENU_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const OWN_PATH = /^\/v1\/menu-images\/[0-9a-f]{64}\.jpg$/;

/** Our own image address, and nothing that only looks like it. */
export const MenuImagePath = z.string().regex(OWN_PATH);
export const isMenuImagePath = (value: string): boolean => OWN_PATH.test(value);
export const menuImagePath = (sha256: string): string => `/v1/menu-images/${sha256}.jpg`;
/** The hash in an address of ours, or null for any other address. */
export const menuImageHash = (value: string): string | null => (OWN_PATH.test(value) ? value.slice(16, 80) : null);

export const MenuImageUploadResponse = z.strictObject({ image_url: MenuImagePath });
export type MenuImageUploadResponse = z.infer<typeof MenuImageUploadResponse>;
