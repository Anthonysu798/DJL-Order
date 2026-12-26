// zh-Hant — MACHINE-DRAFTED, not yet reviewed. 顧客網站新版：每個頁面外圍的框架（側邊欄、頂欄、手機底部分頁）。鍵與 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { frame as source } from "../en-CA/frame.ts";

export const frame = {
  nav: {
    order: "點餐", account: "帳戶", more: "更多",
    home: "首頁", orders: "訂單", group: "一起點餐", credits: "折抵金", addresses: "地址", chat: "對話點餐", search: "搜尋",
    collapse: "收合側邊欄", expand: "展開側邊欄", active: "{count, plural, other {# 筆進行中}}",
  },
  place: { set: "選擇所在區域", change: "正在查看 {place} 附近。更改區域", lead: "填郵遞區號、街區或城市就夠了。顯示餐廳不需要您的街道地址。" },
  search: { label: "搜尋餐點、料理和餐廳" },
  account: { yours: "我的帳戶", named: "我的帳戶，{name}", signIn: "登入", signInNote: "訂單、地址和折抵金" },
  receipt: { title: "一筆訂單的費用", feeAmount: "$1.00", commission: "餐廳佣金", commissionAmount: "0%", total: "每筆加收", thanks: "感謝您的訂購" },
  ticket: {
    track: "您在{store}的訂單：{stage}。查看訂單進度",
    stage: {
      AWAITING_PAYMENT: "正在確認付款", WAITING_FOR_RESTAURANT: "等待餐廳接單", PREPARING: "製作中",
      READY_FOR_PICKUP: "可以取餐了", COURIER_ON_THE_WAY_TO_RESTAURANT: "外送員正前往餐廳", OUT_FOR_DELIVERY: "外送中",
    },
  },
} as const satisfies CatalogShape<typeof source>;
