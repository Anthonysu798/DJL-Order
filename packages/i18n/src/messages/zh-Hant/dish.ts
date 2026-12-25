// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the dish page and sheet. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { dish as source } from "../en-CA/dish.ts";

export const dish = {
  add: "加入訂單",
  included: "已包含",
  chosen: "已選",
  picked: "已選 {chosen}/{max}",
  noteCount: "{used}/{max}",
} as const satisfies CatalogShape<typeof source>;
