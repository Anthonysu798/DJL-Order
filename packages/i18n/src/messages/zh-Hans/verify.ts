// zh-Hans: customer site, new look: the sign-in code step. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { verify as source } from "../en-CA/verify.ts";

export const verify = {
  title: "输入验证码",
  heading: "输入验证码",
  back: "返回",
  lead: "我们已把 6 位验证码发到 {email}。",
  change: "更改",
  codeLabel: "6 位验证码",
  checking: "正在核对验证码",
  confirmed: "验证码正确",
  wrong: "验证码不正确。请查看最新的邮件后重试。",
  triesLeft: "{count, plural, other {还可以试 # 次。}}",
  expired: "这个验证码已失效：已过期，或尝试次数太多。请重新获取。",
  noCode: "还没收到？",
  resend: "发送新的验证码",
  resendIn: "{time} 后可发送",
  resending: "正在发送新的验证码",
  resent: "新的验证码已发送",
  tryAgain: "重试",
  again: { title: "获取新的验证码", send: "把新的验证码发给我" },
  errors: { generic: "验证码没有核对成功。" },
} satisfies CatalogShape<typeof source>;
