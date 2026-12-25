// 员工后台会话的结束（specs/09 §1）：结束前几分钟的提示，以及之后登录页上的说明。
export const staffSession = {
  idle: { title: "您即将被退出。", body: "后台已有一段时间没有使用。为了安全，将在 {count, plural, other {# 分钟}}后自动退出。" },
  limit: { title: "此会话即将结束。", body: "后台会话最长 8 小时。此会话将在 {count, plural, other {# 分钟}}后结束。请完成手头的操作，然后重新登录。" },
  over: { title: "此会话已结束。", body: "请重新登录以继续。此页面上已输入但未保存的内容不会保留。" },
  stay: "保持登录", signIn: "重新登录",
  stayFailed: "请求未能到达服务器", stayFailedBody: "时间到了您仍可能被退出。请检查网络连接后重试。",
  ended: { title: "您已被退出。", body: "您的会话已结束。请重新登录以继续。" },
} as const;
