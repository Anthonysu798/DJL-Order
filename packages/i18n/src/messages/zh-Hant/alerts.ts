// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: notifications. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { alerts as source } from "../en-CA/alerts.ts";

export const alerts = {
  title: "通知",
  lead: "訂單通知只與您的訂單有關。優惠訊息預設關閉，由您自行開啟。",
  order: {
    title: "訂單通知",
    lead: "餐廳接單、餐點備妥以及外送員出發時通知您。",
    auto: "電子郵件或簡訊",
    autoBody: "寄到您結帳時填的電子郵件信箱和手機號碼。",
    autoTag: "自動傳送",
    device: "此裝置上的提醒",
    deviceBody: "每次只為一筆訂單開啟，在該訂單的頁面上操作。",
    receipts: "收據一律會寄到您的電子郵件信箱。",
  },
  offers: {
    title: "優惠與消息",
    lead: "預設關閉，由您自行開啟。您隨時可以在此再次關閉。",
    email: "電子郵件優惠",
    emailBody: "來自 DJL Order 的優惠與消息",
    saved: "已儲存",
    failed: "沒有儲存成功。請再試一次。",
    offline: "您目前離線。連上網路後才能更改。",
  },
} as const satisfies CatalogShape<typeof source>;
