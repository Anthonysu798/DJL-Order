// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the not-found page. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { missing as source } from "../en-CA/missing.ts";

export const missing = {
  title: "找不到頁面",
  body: "連結可能已過期或輸入有誤，或者該頁面屬於另一個帳戶。",
  bodyCustomer: "連結可能已過期或輸入有誤，或者該頁面屬於另一個帳戶。如果您在找某筆訂單，請用下單時的帳戶登入。",
  home: "返回首頁",
  orders: "查看您的訂單",
} as const satisfies CatalogShape<typeof source>;
