// zh-Hans: 顾客网站新版：每个页面外围的框架（侧边栏、顶栏、手机底部标签）。键与 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { frame as source } from "../en-CA/frame.ts";

export const frame = {
  nav: {
    order: "点餐", account: "账户", more: "更多",
    home: "首页", orders: "订单", group: "一起点餐", credits: "抵扣金", addresses: "地址", chat: "对话点餐", search: "搜索",
    collapse: "收起侧边栏", expand: "展开侧边栏", active: "{count, plural, other {# 单进行中}}",
  },
  place: { set: "选择所在区域", change: "正在查看 {place} 附近。更改区域", lead: "填邮编、街区或城市就够了。显示餐厅不需要您的街道地址。" },
  search: { label: "搜索菜品、菜系和餐厅" },
  account: { yours: "我的账户", named: "我的账户，{name}", signIn: "登录", signInNote: "订单、地址和抵扣金" },
  receipt: { title: "一单的费用", feeAmount: "$1.00", commission: "餐厅佣金", commissionAmount: "0%", total: "每单加收", thanks: "感谢您的订购" },
  ticket: {
    track: "您在{store}的订单：{stage}。查看订单进度",
    stage: {
      AWAITING_PAYMENT: "正在确认付款", WAITING_FOR_RESTAURANT: "等待餐厅接单", PREPARING: "制作中",
      READY_FOR_PICKUP: "可以取餐了", COURIER_ON_THE_WAY_TO_RESTAURANT: "骑手正前往餐厅", OUT_FOR_DELIVERY: "配送中",
    },
  },
} as const satisfies CatalogShape<typeof source>;
