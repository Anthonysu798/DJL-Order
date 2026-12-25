// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: sign in. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signin as source } from "../en-CA/signin.ts";

export const signin = {
  title: "登入",
  heading: "登入或建立帳戶",
  lead: "不必記密碼。我們會把 6 位驗證碼寄到您的電子郵件。",
  email: "電子郵件",
  emailExample: "name@example.com",
  emailHint: "如果您點過餐，請使用接收收據的電子郵件。",
  looksRight: "格式正確",
  submit: "把驗證碼寄給我",
  sending: "正在寄送驗證碼",
  browse: "不登入，先逛逛",
  agree: "繼續即表示您同意{terms}和{privacy}。",
  terms: "條款",
  privacyPolicy: "隱私權政策",
  newTab: "在新分頁開啟",
  offline: "您已離線。請連上網路後再取得驗證碼。",
  errors: {
    empty: "請輸入您的電子郵件。",
    format: "請輸入類似 name@example.com 的電子郵件。",
    rateLimited: "請求太頻繁。{count, plural, other {請等待 # 分鐘}}後再試。",
    rateLimitedLater: "請求太頻繁。請稍後再試。",
    offline: "沒有網路連線。請檢查網路後再試。",
    generic: "驗證碼沒有寄出。請再試一次。",
  },
  page: {
    home: "DJL Order 首頁",
    help: "說明",
    pauseWall: "暫停照片捲動",
    playWall: "繼續照片捲動",
    note: "附近餐廳的自取和外送",
    feeNote: "每單固定收費",
    commissionNote: "餐廳訂單佣金",
    claim: "每單固定收費 {fee} · 餐廳訂單佣金 {commission}",
    place: "加拿大 · 金額以加幣計",
    privacy: "隱私權",
  },
} satisfies CatalogShape<typeof source>;
