// zh-Hans: customer site, new look: account settings: profile. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { profile as source } from "../en-CA/profile.ts";

export const profile = {
  title: "个人资料",
  frame: {
    title: "账户设置",
    nav: "设置分区",
    tab: { profile: "个人资料", addresses: "地址", payment: "付款", language: "语言", security: "登录与安全", notifications: "通知" },
  },
  lead: "此账户的姓名和邮箱。您用邮箱登录：我们会发送 6 位验证码，无需密码。",
  name: { title: "姓名", label: "此账户的姓名", none: "还没有姓名" },
  email: { title: "邮箱", none: "此账户没有邮箱" },
  fixed: "姓名和邮箱暂时不能在这里修改。邮箱只显示一部分，旁人无法看到完整地址。",
  more: {
    title: "账户中的其他内容",
    orders: "订单", ordersHint: "以往订单和收据。",
    credits: "抵扣金", creditsHint: "下次订单可抵扣。",
    invite: "邀请朋友", inviteHint: "您的链接和邀请规则。",
  },
  data: {
    lead: "带走一份副本，或请我们删除账户。",
    copyTitle: "您的数据副本",
    deleteTitle: "删除您的账户",
    deleteHint: "会移除您的姓名、联系方式和地址。我们会先请您确认。",
    requestedTitle: "已申请删除",
  },
  session: { title: "这台设备", hint: "在您退出登录之前，这里会保持登录。" },
  loading: "正在加载个人资料",
} as const satisfies CatalogShape<typeof source>;
