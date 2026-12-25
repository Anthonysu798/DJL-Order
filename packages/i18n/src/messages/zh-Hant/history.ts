// zh-Hant — MACHINE-DRAFTED, not yet reviewed. 顧客網站新版：/account/orders 的訂單列表。鍵與 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { history as source } from "../en-CA/history.ts";

export const history = {
  title: "我的訂單",
  lead: { live: "{count, plural, other {# 筆進行中}}", none: "最新的排在前面", empty: "這裡還沒有內容" },
  offline: "您已離線。重新連線之前，此列表可能不是最新的。",
  loading: "正在載入您的訂單",
  live: {
    title: "進行中",
    placed: "下訂於 {day}",
    total: "合計",
    track: "查看訂單進度",
    trackLabel: "查看您在{store}的訂單進度。{stage}。下訂於 {when}。合計 {total}。",
    stage: {
      AWAITING_PAYMENT: "正在確認付款", WAITING_FOR_RESTAURANT: "等待餐廳接單", PREPARING: "製作中",
      READY_FOR_PICKUP: "可以取餐了", COURIER_ON_THE_WAY_TO_RESTAURANT: "外送員正前往餐廳", OUT_FOR_DELIVERY: "外送中",
    },
    step: { payment: "付款", sent: "已送出", preparing: "製作", ready: "已備好", done: "完成" },
  },
  past: {
    title: "歷史訂單",
    status: { DELIVERED: "已送達", COMPLETED: "已完成", CANCELED: "已取消", REFUNDED: "已退款", PAYMENT_ISSUE: "付款有狀況" },
    again: "再訂一次", againFrom: "在{store}再訂一次，與 {day} 的訂單相同",
    receipt: "收據", receiptFrom: "{store} {day} 訂單的收據",
    details: "詳情", detailsFrom: "{store} {day} 訂單的詳情",
    help: "協助", helpWith: "就 {store} {day} 的訂單取得協助",
    more: "顯示更早的訂單", moreFailed: "無法載入更早的訂單。請再試一次。",
    loaded: "{count, plural, other {已顯示另外 # 筆更早的訂單}}",
  },
  empty: { title: "還沒有訂單", body: "下訂後，您可以在這裡查看進度，之後也能在這裡找到收據。", find: "找點吃的" },
  failed: { title: "無法載入您的訂單", body: "您的訂單沒有遺失。請檢查網路連線，然後再試一次。", retry: "再試一次", busy: "載入中…" },
} as const satisfies CatalogShape<typeof source>;
