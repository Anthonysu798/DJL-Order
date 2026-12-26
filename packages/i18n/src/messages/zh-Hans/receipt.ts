// zh-Hans: customer site, new look: the receipt. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { receipt as source } from "../en-CA/receipt.ts";

export const receipt = {
  title: "收据",
  loading: "正在加载收据…",
  facts: { order: "订单号", placed: "下单时间", how: "订单类型" },
  items: "餐品",
  refunds: "退款",
  actions: { label: "收据操作", help: "就此订单获取帮助" },
  error: { title: "无法加载收据", body: "请检查网络后重试。您的订单不受影响。" },
  offline: "网络已断开。恢复联网后会自动加载收据。",
} as const satisfies CatalogShape<typeof source>;
