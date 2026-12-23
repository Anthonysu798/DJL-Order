// Message key type only (no catalog values), so browser code can type `t()` without bundling any catalog.
import type { Leaves } from "../translate/index.ts";
import type { Catalog } from "./en-CA/index.ts";

export type MessageKey = Leaves<Catalog>;
