// zh-Hans: customer site, new look: the dish page and sheet. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { dish as source } from "../en-CA/dish.ts";

export const dish = {
  add: "加入订单",
  included: "已包含",
  chosen: "已选",
  picked: "已选 {chosen}/{max}",
  noteCount: "{used}/{max}",
} as const satisfies CatalogShape<typeof source>;
