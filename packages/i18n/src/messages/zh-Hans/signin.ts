// zh-Hans: customer site, new look: sign in. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signin as source } from "../en-CA/signin.ts";

export const signin = {
  title: "登录",
  heading: "登录或创建账户",
  lead: "无需记密码。我们会把 6 位验证码发到您的邮箱。",
  email: "电子邮箱",
  emailExample: "name@example.com",
  emailHint: "如果您点过餐，请使用接收收据的邮箱。",
  looksRight: "格式正确",
  submit: "把验证码发给我",
  sending: "正在发送验证码",
  browse: "不登录，先逛逛",
  agree: "继续即表示您同意{terms}和{privacy}。",
  terms: "条款",
  privacyPolicy: "隐私政策",
  newTab: "在新标签页打开",
  offline: "您已离线。请连接网络后再获取验证码。",
  errors: {
    empty: "请输入您的电子邮箱。",
    format: "请输入类似 name@example.com 的邮箱。",
    rateLimited: "请求太频繁。{count, plural, other {请等待 # 分钟}}后再试。",
    rateLimitedLater: "请求太频繁。请稍后再试。",
    offline: "没有网络连接。请检查网络后再试。",
    generic: "验证码没有发出。请再试一次。",
  },
  page: {
    home: "DJL Order 首页",
    help: "帮助",
    pauseWall: "暂停照片滚动",
    playWall: "继续照片滚动",
    note: "附近餐厅的自取和配送",
    feeNote: "每单固定收费",
    commissionNote: "餐厅订单佣金",
    claim: "每单固定收费 {fee} · 餐厅订单佣金 {commission}",
    place: "加拿大 · 价格以加元计",
    privacy: "隐私",
  },
} satisfies CatalogShape<typeof source>;
