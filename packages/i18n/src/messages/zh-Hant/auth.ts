// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 商家登入。
export const auth = {
  signUp: { title: "讓您的餐廳加入 DJL Order", lead: "訂單 0% 佣金。我們會把驗證碼寄到您的電子郵件，不需要密碼。", firstName: "名字", lastName: "姓氏", continue: "繼續", newHere: "第一次使用 DJL Order？", cta: "設定您的餐廳", signIn: "登入", haveAccount: "已經在 DJL Order 上了？" },
  title: "登入 DJL Order",
  lead: "餐廳管理後台。我們會把 6 位數驗證碼寄到您的電子郵件，不需要密碼。",
  email: { label: "工作電子郵件", hint: "請使用餐廳註冊時的電子郵件。", submit: "寄送驗證碼" },
  code: {
    label: "6 位數驗證碼",
    hint: "已寄至 {email}，10 分鐘內有效。",
    submit: "登入",
    resend: "重新寄送驗證碼",
    changeEmail: "改用其他電子郵件",
  },
  errors: {
    invalidEmail: "請輸入有效的電子郵件，例如 name@restaurant.ca。",
    wrongCode: "驗證碼不正確。請查看最新的郵件後重試。",
    expired: "驗證碼已過期，請重新寄送。",
    rateLimited: "要求驗證碼次數過多，請 15 分鐘後再試。",
    generic: "目前無法登入，請重試。",
  },
  devMailbox: "本機開發：驗證碼會寄到 Mailpit（127.0.0.1:18025）。",
  signedOut: "您已登出。",
  noStores: { title: "還沒有門市", body: "您的帳戶尚未連結任何餐廳。請店主邀請您，或自行建立門市。" },
  codeEmail: { subject: "您的 DJL Order 登入驗證碼", body: "您的 DJL Order 登入驗證碼是 {code}，10 分鐘內有效。如果不是您本人操作，請忽略此郵件。" },
  phoneCode: { sms: "DJL Order：{code} 是確認餐廳電話的驗證碼，10 分鐘內有效。我們絕不會打電話索取驗證碼。", alerts: "DJL Order：{code} 是透過簡訊接收 {store} 訂單提醒的驗證碼。如果不是您本人操作，請忽略，您不會收到提醒。" },
} as const;
