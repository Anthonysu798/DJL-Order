// zh-Hans: customer site, new look: the sign-in gate, expired session and too-many-tries pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { gate as source } from "../en-CA/gate.ts";

export const gate = {
  title: "请先登录",
  lead: "此页面属于您的账户。登录后，我们会直接带您回到这里。",
  opening: "您刚才要打开的页面",
  page: {
    account: "您的账户", orders: "您的订单", order: "您的订单", addresses: "您的地址", credits: "您的抵扣金",
    invite: "邀请朋友", cards: "付款方式", checkout: "您的结账页面",
  },
  signIn: "登录",
  browse: "不登录，继续浏览",
  place: "加拿大 · 价格以加元计",
  ref: "编号 {code}",
  tooMany: {
    title: "请求过于频繁",
    lead: "请稍等片刻再试。您的账户和订单都没有问题。",
    wait: "距离可以重试还有",
    ready: "现在可以重试了",
    waitLabel: "{seconds, plural, other {# 秒后可以重试}}",
    retryIn: "{time} 后重试",
    retry: "重试",
    home: "返回首页",
  },
} as const satisfies CatalogShape<typeof source>;
