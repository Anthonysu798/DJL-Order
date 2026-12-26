// zh-Hans: 顾客网站新版：/account/orders 的订单列表。键与 en-CA 相同。
import type { CatalogShape } from "../../translate/index.ts";
import type { history as source } from "../en-CA/history.ts";

export const history = {
  title: "我的订单",
  lead: { live: "{count, plural, other {# 单进行中}}", none: "最新的排在前面", empty: "这里还没有内容" },
  offline: "您已离线。重新联网之前，此列表可能不是最新的。",
  loading: "正在加载您的订单",
  live: {
    title: "进行中",
    placed: "下单时间：{day}",
    total: "合计",
    track: "查看订单进度",
    trackLabel: "查看您在{store}的订单进度。{stage}。下单时间：{when}。合计 {total}。",
    stage: {
      AWAITING_PAYMENT: "正在确认付款", WAITING_FOR_RESTAURANT: "等待餐厅接单", PREPARING: "制作中",
      READY_FOR_PICKUP: "可以取餐了", COURIER_ON_THE_WAY_TO_RESTAURANT: "骑手正前往餐厅", OUT_FOR_DELIVERY: "配送中",
    },
    step: { payment: "付款", sent: "已发送", preparing: "制作", ready: "已备好", done: "完成" },
  },
  past: {
    title: "历史订单",
    status: { DELIVERED: "已送达", COMPLETED: "已完成", CANCELED: "已取消", REFUNDED: "已退款", PAYMENT_ISSUE: "付款有问题" },
    again: "再来一单", againFrom: "在{store}再来一单，与 {day} 的订单相同",
    receipt: "收据", receiptFrom: "{store} {day} 订单的收据",
    details: "详情", detailsFrom: "{store} {day} 订单的详情",
    help: "帮助", helpWith: "就 {store} {day} 的订单获取帮助",
    more: "显示更早的订单", moreFailed: "无法加载更早的订单。请重试。",
    loaded: "{count, plural, other {已显示另外 # 个更早的订单}}",
  },
  empty: { title: "还没有订单", body: "下单后，您可以在这里查看进度，以后也能在这里找到收据。", find: "找点吃的" },
  failed: { title: "无法加载您的订单", body: "您的订单没有丢失。请检查网络连接，然后重试。", retry: "重试", busy: "加载中…" },
} as const satisfies CatalogShape<typeof source>;
