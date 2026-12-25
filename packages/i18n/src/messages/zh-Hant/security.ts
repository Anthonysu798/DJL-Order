// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: security. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { security as source } from "../en-CA/security.ts";

export const security = {
  title: "登入與安全",
  lead: "DJL Order 不使用密碼。登入時，我們會把 6 位數驗證碼寄到您的電子郵件信箱。",
  codes: {
    title: "一次性驗證碼",
    email: "電子郵件驗證碼",
    noEmail: "寄到您登入用的電子郵件信箱",
    note: "每組驗證碼只能用一次，10 分鐘後失效。",
  },
  device: {
    title: "此裝置",
    name: "此瀏覽器",
    tag: "已登入",
    body: "您已在此瀏覽器登入。",
    signOut: "登出",
    failed: "您仍在登入狀態。請檢查網路連線後再試一次。",
  },
} as const satisfies CatalogShape<typeof source>;
