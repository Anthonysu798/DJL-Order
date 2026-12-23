// zh-Hans: 商家登录。
export const auth = {
  signUp: { title: "让您的餐厅入驻 DJL Order", lead: "订单 0% 佣金。我们会把验证码发到您的邮箱，无需密码。", firstName: "名", lastName: "姓", continue: "继续", newHere: "第一次使用 DJL Order？", cta: "设置您的餐厅", signIn: "登录", haveAccount: "已经入驻 DJL Order？" },
  title: "登录 DJL Order",
  lead: "餐厅后台。我们会把 6 位验证码发到您的邮箱，无需密码。",
  email: { label: "工作邮箱", hint: "请使用餐厅注册时的邮箱。", submit: "发送验证码" },
  code: {
    label: "6 位验证码",
    hint: "已发送至 {email}，10 分钟内有效。",
    submit: "登录",
    resend: "重新发送",
    changeEmail: "换一个邮箱",
  },
  errors: {
    invalidEmail: "请输入有效邮箱，例如 name@restaurant.ca。",
    wrongCode: "验证码不正确。请查看最新的邮件后重试。",
    expired: "验证码已过期，请重新发送。",
    rateLimited: "请求次数过多，请 15 分钟后再试。",
    generic: "暂时无法登录，请重试。",
  },
  devMailbox: "本地开发：验证码会发到 Mailpit（127.0.0.1:18025）。",
  signedOut: "您已退出登录。",
  noStores: { title: "还没有门店", body: "您的账号还没有关联餐厅。请让店主邀请您，或自行创建门店。" },
  codeEmail: { subject: "您的 DJL Order 登录验证码", body: "您的 DJL Order 登录验证码是 {code}，10 分钟内有效。如果不是您本人操作，请忽略此邮件。" },
  phoneCode: { sms: "DJL Order：{code} 是确认餐厅电话的验证码，10 分钟内有效。我们绝不会打电话索要验证码。", alerts: "DJL Order：{code} 是通过短信接收 {store} 订单提醒的验证码。如果不是您本人操作，请忽略，您不会收到提醒。" },
} as const;
