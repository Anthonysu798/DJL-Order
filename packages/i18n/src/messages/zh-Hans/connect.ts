// zh-Hans: machine-drafted, pending professional review (07 §8).
// /account/connect (06 §11): somebody lets ChatGPT or Claude use their account.
export const connect = {
  title: "连接 ChatGPT 或 Claude",
  lead: "允许您的助手使用这个 DJL Order 账户。",
  over: "这次连接已失效。请在您的助手中重新开始。",
  as: "您当前登录的账户是 {email}。",
  may: "它可以做什么",
  can: { carts: "为您添加购物车并准备订单", orders: "查看您的订单及状态", addresses: "使用您保存的地址，但看不到街道" },
  never: "它不能更改您的账户，每次付款仍需要您亲自点按。您可以随时在助手中断开连接。",
  action: "连接",
  stranger: "只有当您自己在助手中发起此操作时才继续。下一页会显示是哪个应用在请求：只有是 ChatGPT 或 Claude 时才允许。如果是别人发给您的链接，请关闭本页。",
  again: "为了您的安全，连接助手前请重新登录一次。",
  againAction: "重新登录",
  failed: "操作没有成功。请稍后再试。",
} as const;
