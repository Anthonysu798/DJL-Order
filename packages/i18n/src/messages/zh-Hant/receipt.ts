// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the receipt. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { receipt as source } from "../en-CA/receipt.ts";

export const receipt = {
  title: "收據",
  loading: "正在載入收據…",
  facts: { order: "訂單編號", placed: "下單時間", how: "訂單類型" },
  items: "餐點",
  refunds: "退款",
  actions: { label: "收據操作", help: "取得這筆訂單的協助" },
  error: { title: "無法載入收據", body: "請檢查網路連線後重試。您的訂單不受影響。" },
  offline: "網路已中斷。恢復連線後會自動載入收據。",
} as const satisfies CatalogShape<typeof source>;
