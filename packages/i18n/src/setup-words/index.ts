// Restaurant setup in the 28 languages the site has no catalog for (07 §8). First drafts: a native reader must check each one
// before launch, and the page says so. Only the `onboarding` words exist; everything else stays in the site's language. The
// agreement a restaurant signs is the English one, whatever language it was read in (onboarding.agreement.official).
import type { Catalog } from "../messages/index.ts"; // type only: no catalog in the bundle
import { flattenCatalog, type CatalogShape, type FlatMessages } from "../translate/index.ts";

export type SetupWords = CatalogShape<Catalog["onboarding"]>;
type Load = () => Promise<{ readonly onboarding: SetupWords }>;

// One file per language, fetched only when somebody picks it.
const LOADERS: Readonly<Record<string, Load>> = {
  ar: () => import("./words/ar.ts"),
  bn: () => import("./words/bn.ts"),
  nl: () => import("./words/nl.ts"),
  fil: () => import("./words/fil.ts"),
  de: () => import("./words/de.ts"),
  el: () => import("./words/el.ts"),
  gu: () => import("./words/gu.ts"),
  he: () => import("./words/he.ts"),
  hi: () => import("./words/hi.ts"),
  id: () => import("./words/id.ts"),
  it: () => import("./words/it.ts"),
  ja: () => import("./words/ja.ts"),
  ko: () => import("./words/ko.ts"),
  fa: () => import("./words/fa.ts"),
  pl: () => import("./words/pl.ts"),
  pt: () => import("./words/pt.ts"),
  pa: () => import("./words/pa.ts"),
  ro: () => import("./words/ro.ts"),
  ru: () => import("./words/ru.ts"),
  es: () => import("./words/es.ts"),
  sw: () => import("./words/sw.ts"),
  sv: () => import("./words/sv.ts"),
  ta: () => import("./words/ta.ts"),
  th: () => import("./words/th.ts"),
  tr: () => import("./words/tr.ts"),
  uk: () => import("./words/uk.ts"),
  ur: () => import("./words/ur.ts"),
  vi: () => import("./words/vi.ts"),
};

export const SETUP_LANGUAGES: readonly string[] = Object.keys(LOADERS);
/** Written right to left. */
export const SETUP_RTL: ReadonlySet<string> = new Set(["ar", "fa", "he", "ur"]);

export function hasSetupWords(code: string): boolean {
  return Object.hasOwn(LOADERS, code);
}

/** The setup words of one language as flat `onboarding.…` keys, or null when there are none. */
export async function loadSetupWords(code: string): Promise<FlatMessages | null> {
  const load = Object.hasOwn(LOADERS, code) ? LOADERS[code] : undefined;
  if (!load) return null;
  const { onboarding: words } = await load();
  return flattenCatalog({ onboarding: words });
}
