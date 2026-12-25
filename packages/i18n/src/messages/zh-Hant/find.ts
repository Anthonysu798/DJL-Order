// zh-Hant — MACHINE-DRAFTED, not yet reviewed. 顧客網站新版：搜尋頁、餐廳卡片和篩選條件。鍵與 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { find as source } from "../en-CA/find.ts";

export const find = {
  title: "搜尋",
  heading: { near: "{place} 附近的餐廳", nearYou: "您附近的餐廳", queryNear: "{place} 附近的「{query}」", queryNearYou: "您附近的「{query}」" },
  filters: { label: "篩選", pickup: "可自取", delivery: "可外送" },
  sort: { label: "排序方式", best: "最相關", nearest: "距離最近" },
  card: { minutes: "{minutes} 分鐘", range: "{low}–{high} 分鐘", pickupOnly: "僅限自取", deliveryOnly: "僅限外送", fee: "外送費 {fee}" },
  note: {
    flat: "菜單價格就是餐廳自己的價格。每筆固定收取 {fee} 服務費。",
    upTo: "菜單價格就是餐廳自己的價格。每筆服務費最多 {fee}，付款前會顯示。",
    none: "菜單價格就是餐廳自己的價格。",
  },
  nearby: "您附近正在營業",
} as const satisfies CatalogShape<typeof source>;
