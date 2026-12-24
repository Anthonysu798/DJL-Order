// The one list of legal texts that were ever on the site, newest first (S6). Tapping Pay stores the version with the
// order, and the receipt links to that text (/legal/terms?v=…).
// When the text of legal.ts changes, in any language: copy the old legal.ts files into `text` of the version that is first
// now, then add the new version above it. Versions are at most 20 characters.
// TODO(legal): the text is a draft; drop "-draft" with the version a lawyer has approved.
import type { Locale } from "../locale/index.ts";
import { createTranslator, flattenCatalog, type CatalogShape, type Translate, type TranslatorOptions } from "../translate/index.ts";
import type { Catalog } from "./catalogs.ts";
import { getTranslator } from "./getTranslator.ts";
import type { MessageKey } from "./keys.ts";

type LegalText = CatalogShape<Pick<Catalog, "legal">>;
export interface TermsVersion {
  readonly version: string;
  /** The words of an older version by language. Left out for the newest, which is legal.ts, and where the words are gone. */
  readonly text?: Readonly<Record<Locale, LegalText>>;
}

const VERSIONS: readonly [TermsVersion, ...TermsVersion[]] = [
  { version: "2026-12-24-draft" },
];
export const TERMS_VERSION: string = VERSIONS[0].version;

export interface ShownTerms {
  readonly version: string;
  /** CURRENT. OLDER: the words of that day. OLDER_GONE: the current words, for a version we no longer have the words of. */
  readonly state: "CURRENT" | "OLDER" | "OLDER_GONE";
  readonly t: Translate<MessageKey>;
}

/** The text to show for `?v=`. A version that never existed gives the current text. */
export function termsText(asked: string | undefined, locale: Locale, options?: TranslatorOptions, versions: readonly [TermsVersion, ...TermsVersion[]] = VERSIONS): ShownTerms {
  const [newest, ...older] = versions;
  const t = getTranslator(locale, options);
  const found = older.find((v) => v.version === asked);
  if (!found) return { version: newest.version, state: "CURRENT", t };
  if (!found.text) return { version: found.version, state: "OLDER_GONE", t };
  return { version: found.version, state: "OLDER", t: createTranslator<MessageKey>(flattenCatalog(found.text[locale]), locale, options) };
}
