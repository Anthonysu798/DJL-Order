// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the sign-in code step. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { verify as source } from "../en-CA/verify.ts";

export const verify = {
  title: "輸入驗證碼",
  heading: "輸入驗證碼",
  back: "返回",
  lead: "我們已把 6 位驗證碼寄到 {email}。",
  change: "更改",
  codeLabel: "6 位驗證碼",
  checking: "正在核對驗證碼",
  confirmed: "驗證碼正確",
  wrong: "驗證碼不正確。請查看最新的郵件後重試。",
  triesLeft: "{count, plural, other {還可以試 # 次。}}",
  expired: "此驗證碼已失效：已過期，或嘗試次數太多。請重新取得。",
  noCode: "還沒收到？",
  resend: "寄送新的驗證碼",
  resendIn: "{time} 後可寄送",
  resending: "正在寄送新的驗證碼",
  resent: "新的驗證碼已寄出",
  tryAgain: "重試",
  again: { title: "取得新的驗證碼", send: "把新的驗證碼寄給我" },
  errors: { generic: "驗證碼沒有核對成功。" },
} satisfies CatalogShape<typeof source>;
