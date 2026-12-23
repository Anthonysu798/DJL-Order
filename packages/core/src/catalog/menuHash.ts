// content_hash = SHA-256 of the canonical JSON of the id-free menu (specs/02 §2, CAT-014).
import { createHash, randomBytes } from "node:crypto";
import { canonicalJson, menuCanonical, type MenuContent } from "@maple/domain";

export function contentHash(content: MenuContent): Buffer {
  return createHash("sha256").update(canonicalJson(menuCanonical(content))).digest();
}

/** ASCII slug of a name: accents dropped, lower case, words joined by "-", at most 40 characters. */
function slug(name: string): string {
  const s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return s.length > 0 ? s : "item";
}

/**
 * New stable key for a manually created item, group or option: slug + 4 random hex (02 §2, `brown-sugar-boba-7f3a`).
 * Never reuses a key in `taken`, and adds the new key to it.
 */
export function newStableKey(name: string, taken: Set<string>): string {
  for (;;) {
    const key = `${slug(name)}-${randomBytes(2).toString("hex")}`;
    if (!taken.has(key)) {
      taken.add(key);
      return key;
    }
  }
}
