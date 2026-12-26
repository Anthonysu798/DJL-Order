// zh-Hans: customer site, new look: the not-found page. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { missing as source } from "../en-CA/missing.ts";

export const missing = {
  title: "找不到页面",
  body: "链接可能已过期或输入有误，或者该页面属于另一个账户。",
  bodyCustomer: "链接可能已过期或输入有误，或者该页面属于另一个账户。如果您在找某个订单，请用下单时的账户登录。",
  home: "返回首页",
  orders: "查看您的订单",
} as const satisfies CatalogShape<typeof source>;
