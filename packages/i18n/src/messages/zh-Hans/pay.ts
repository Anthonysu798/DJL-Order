// zh-Hans: customer site, new look: checkout. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { pay as source } from "../en-CA/pay.ts";

export const pay = {
  title: "结账",
  help: "帮助",
  back: "返回{store}",
  how: {
    title: "取餐方式",
    pickupAt: "到{store}自取",
    delivery: "配送上门",
  },
  order: {
    items: "{count, plural, other {# 件}}",
    sub: "{mode} · {items}",
  },
  bill: { title: "您的账单" },
  payment: {
    next: "点击「支付」后会打开安全支付表单，在那里填写银行卡信息。",
    cap: "餐厅接单后才会扣款。",
  },
} as const satisfies CatalogShape<typeof source>;
