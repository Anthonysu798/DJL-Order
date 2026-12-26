// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: checkout. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { pay as source } from "../en-CA/pay.ts";

export const pay = {
  title: "結帳",
  help: "說明",
  back: "返回{store}",
  how: {
    title: "取餐方式",
    pickupAt: "到{store}自取",
    delivery: "外送到府",
  },
  order: {
    items: "{count, plural, other {# 件}}",
    sub: "{mode} · {items}",
  },
  bill: { title: "您的帳單" },
  payment: {
    next: "按下「支付」後會開啟安全付款表單，在那裡填寫信用卡資料。",
    cap: "餐廳接受後才會扣款。",
  },
} as const satisfies CatalogShape<typeof source>;
