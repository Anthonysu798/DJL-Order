// zh-Hans: customer site, new look: account settings: security. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { security as source } from "../en-CA/security.ts";

export const security = {
  title: "登录与安全",
  lead: "DJL Order 不使用密码。登录时，我们会把 6 位验证码发到您的邮箱。",
  codes: {
    title: "一次性验证码",
    email: "邮件验证码",
    noEmail: "发到您登录用的邮箱",
    note: "每个验证码只能用一次，10 分钟后失效。",
  },
  device: {
    title: "此设备",
    name: "此浏览器",
    tag: "已登录",
    body: "您已在此浏览器上登录。",
    signOut: "退出登录",
    failed: "您仍处于登录状态。请检查网络连接后重试。",
  },
} as const satisfies CatalogShape<typeof source>;
