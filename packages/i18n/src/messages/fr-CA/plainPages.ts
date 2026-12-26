// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: plain text pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { plainPages as source } from "../en-CA/plainPages.ts";

export const plainPages = { title: "Information", onThisPage: "Sur cette page" } as const satisfies CatalogShape<typeof source>;
