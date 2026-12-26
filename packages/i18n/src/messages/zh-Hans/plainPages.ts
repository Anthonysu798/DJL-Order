// zh-Hans: customer site, new look: plain text pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { plainPages as source } from "../en-CA/plainPages.ts";

export const plainPages = { title: "信息", onThisPage: "本页内容" } as const satisfies CatalogShape<typeof source>;
