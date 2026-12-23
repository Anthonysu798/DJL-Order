// All catalogs by locale (server side only: browsers receive one flattened locale via messagesFor).
import type { Locale } from "../locale/index.ts";
import type { CatalogShape } from "../translate/index.ts";
import { enCA, type Catalog } from "./en-CA/index.ts";
import { frCA } from "./fr-CA/index.ts";
import { zhHans } from "./zh-Hans/index.ts";
import { zhHant } from "./zh-Hant/index.ts";

export type { Catalog };
export const CATALOGS: Readonly<Record<Locale, CatalogShape<Catalog>>> = { "en-CA": enCA, "fr-CA": frCA, "zh-Hans": zhHans, "zh-Hant": zhHant };
