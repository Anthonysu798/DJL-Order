// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: plain text pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { plainPages as source } from "../en-CA/plainPages.ts";

export const plainPages = { title: "資訊", onThisPage: "本頁內容" } as const satisfies CatalogShape<typeof source>;
