// The photos someone adds to a report. They go up one by one after the report itself, so a slow connection or a bad file
// never costs them what they wrote.
import { ApiFailure } from "../api/index.ts";
import { trackingApi } from "../order-tracking/index.ts";

export const MAX_PHOTOS = 3;
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 10 * 1024 * 1024;

/** `key` stays with the photo, so sending it again is the same upload. */
export interface Photo { readonly key: string; readonly file: File }
export type PhotoProblem = "type" | "size" | "many";
export interface PhotosLeft { readonly caseId: string; readonly waiting: readonly Photo[]; readonly unreadable: number }

export function addPhotos(have: readonly Photo[], chosen: readonly File[]): { readonly photos: readonly Photo[]; readonly problem: PhotoProblem | null } {
  const fits = chosen.filter((f) => PHOTO_TYPES.split(",").includes(f.type) && f.size > 0 && f.size <= MAX_BYTES);
  const photos = [...have, ...fits.map((file) => ({ key: crypto.randomUUID(), file }))];
  const problem = chosen.some((f) => !PHOTO_TYPES.split(",").includes(f.type)) ? "type" : fits.length < chosen.length ? "size" : photos.length > MAX_PHOTOS ? "many" : null;
  return { photos: photos.slice(0, MAX_PHOTOS), problem };
}

/** What still has to go, and how many can never go. */
export async function sendPhotos(orderId: string, token: string | null, caseId: string, photos: readonly Photo[]): Promise<PhotosLeft> {
  const waiting: Photo[] = [];
  let unreadable = 0;
  for (const p of photos) {
    try { await trackingApi.photo(orderId, token, caseId, p.file, p.key); } catch (e) {
      if (e instanceof ApiFailure && (e.code === "VALIDATION_FAILED" || e.code === "PAYLOAD_TOO_LARGE")) unreadable++; else waiting.push(p);
    }
  }
  return { caseId, waiting, unreadable };
}
