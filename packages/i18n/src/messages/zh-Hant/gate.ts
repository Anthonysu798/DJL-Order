// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the sign-in gate, expired session and too-many-tries pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { gate as source } from "../en-CA/gate.ts";

export const gate = {
  title: "請先登入",
  lead: "此頁面屬於您的帳戶。登入後，我們會直接帶您回到這裡。",
  opening: "您剛才要開啟的頁面",
  page: {
    account: "您的帳戶", orders: "您的訂單", order: "您的訂單", addresses: "您的地址", credits: "您的折抵金",
    invite: "邀請朋友", cards: "付款方式", checkout: "您的結帳頁面",
  },
  signIn: "登入",
  browse: "不登入，繼續瀏覽",
  place: "加拿大 · 價格以加幣計",
  ref: "編號 {code}",
  tooMany: {
    title: "請求過於頻繁",
    lead: "請稍候片刻再試。您的帳戶和訂單都沒有問題。",
    wait: "距離可以重試還有",
    ready: "現在可以重試了",
    waitLabel: "{seconds, plural, other {# 秒後可以重試}}",
    retryIn: "{time} 後重試",
    retry: "重試",
    home: "返回首頁",
  },
} as const satisfies CatalogShape<typeof source>;
