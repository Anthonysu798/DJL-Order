// zh-Hans: customer site, new look: account settings: notifications. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { alerts as source } from "../en-CA/alerts.ts";

export const alerts = {
  title: "通知",
  lead: "订单通知只与您的订单有关。优惠信息默认关闭，由您自行开启。",
  order: {
    title: "订单通知",
    lead: "餐厅接单、餐点备好以及骑手出发时通知您。",
    auto: "邮件或短信",
    autoBody: "发到您结账时填写的邮箱和手机号。",
    autoTag: "自动发送",
    device: "此设备上的提醒",
    deviceBody: "每次只为一笔订单开启，在该订单的页面上操作。",
    receipts: "收据始终会发到您的邮箱。",
  },
  offers: {
    title: "优惠与消息",
    lead: "默认关闭，由您自行开启。您随时可以在这里再次关闭。",
    email: "邮件优惠",
    emailBody: "来自 DJL Order 的优惠与消息",
    saved: "已保存",
    failed: "没有保存成功。请重试。",
    offline: "您已离线。联网后才能更改。",
  },
} as const satisfies CatalogShape<typeof source>;
