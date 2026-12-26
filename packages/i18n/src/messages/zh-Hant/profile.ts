// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: profile. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { profile as source } from "../en-CA/profile.ts";

export const profile = {
  title: "個人資料",
  frame: {
    title: "帳戶設定",
    nav: "設定分區",
    tab: { profile: "個人資料", addresses: "地址", payment: "付款", language: "語言", security: "登入與安全", notifications: "通知" },
  },
  lead: "此帳戶的姓名和電子郵件。您用電子郵件登入：我們會寄出 6 位數驗證碼，不需要密碼。",
  name: { title: "姓名", label: "此帳戶的姓名", none: "還沒有姓名" },
  email: { title: "電子郵件", none: "此帳戶沒有電子郵件" },
  fixed: "姓名和電子郵件暫時不能在這裡修改。電子郵件只顯示一部分，旁人無法看到完整地址。",
  more: {
    title: "帳戶中的其他內容",
    orders: "訂單", ordersHint: "過去的訂單和收據。",
    credits: "折抵金", creditsHint: "下次訂單可折抵。",
    invite: "邀請朋友", inviteHint: "您的連結和邀請規則。",
  },
  data: {
    lead: "帶走一份副本，或請我們刪除帳戶。",
    copyTitle: "您的資料副本",
    deleteTitle: "刪除您的帳戶",
    deleteHint: "會移除您的姓名、聯絡方式和地址。我們會先請您確認。",
    requestedTitle: "已申請刪除",
  },
  session: { title: "這台裝置", hint: "在您登出之前，這裡會保持登入。" },
  loading: "正在載入個人資料",
} as const satisfies CatalogShape<typeof source>;
