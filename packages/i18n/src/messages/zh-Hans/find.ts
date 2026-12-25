// zh-Hans: 顾客网站新版：搜索页、餐厅卡片和筛选条件。键与 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { find as source } from "../en-CA/find.ts";

export const find = {
  title: "搜索",
  heading: { near: "{place} 附近的餐厅", nearYou: "您附近的餐厅", queryNear: "{place} 附近的“{query}”", queryNearYou: "您附近的“{query}”" },
  filters: { label: "筛选", pickup: "可自取", delivery: "可配送" },
  sort: { label: "排序方式", best: "最相关", nearest: "距离最近" },
  card: { minutes: "{minutes} 分钟", range: "{low}–{high} 分钟", pickupOnly: "仅限自取", deliveryOnly: "仅限配送", fee: "配送费 {fee}" },
  note: {
    flat: "菜单价格就是餐厅自己的价格。每单固定收取 {fee} 服务费。",
    upTo: "菜单价格就是餐厅自己的价格。每单服务费最多 {fee}，付款前会显示。",
    none: "菜单价格就是餐厅自己的价格。",
  },
  nearby: "您附近正在营业",
} as const satisfies CatalogShape<typeof source>;
