// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: sign up. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signup as source } from "../en-CA/signup.ts";

export const signup = {
  title: "建立帳戶",
  lastStep: "最後一步",
  heading: "完成您的帳戶",
  lead: "請填寫姓名，方便餐廳知道訂單是誰的。",
  emailKind: "電子郵件",
  verified: "已驗證",
  firstName: "名字",
  lastName: "姓氏",
  label: { title: "餐廳會看到", empty: "您的姓名", kind: "訂單標籤" },
  offers: { title: "透過電子郵件寄送 DJL Order 的優惠給我", note: "非必要。您可以隨時取消訂閱。" },
  submit: "建立帳戶",
  creating: "正在建立您的帳戶",
  agree: "建立帳戶即表示您同意{terms}和{privacy}。",
  offersUnsaved: "您已登入。接收優惠的意願沒有儲存成功：您可以在帳戶中開啟。",
  continue: "繼續",
  errors: {
    first: "請輸入您的名字。",
    last: "請輸入您的姓氏。",
    name: "請檢查姓名後再試。",
    generic: "帳戶沒有建立成功。請再試一次。",
  },
} satisfies CatalogShape<typeof source>;
