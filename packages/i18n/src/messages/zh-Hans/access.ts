// 控制台的员工登录页（09 §1），zh-Hans。
export const access = {
  search: "搜索员工", didReset: "登录已重置", figures: { staff: "有员工权限的人", passkey: "已有通行密钥", bare: "没有第二步验证", locked: "目前被锁定" },
  title: "员工登录", mine: "您的通行密钥", mineBoth: "您也可以使用验证器应用。", minePasskeys: "建议在第二台设备上也添加一个，以免丢失电脑后无法登录。",
  staff: "所有有员工权限的人", staffHint: "手机或电脑丢了？请先通过语音或当面确认本人，再重置第二步验证。",
  passkeys: "{quantity, plural, other {# 个通行密钥}}", authenticator: "验证器应用", nothing: "尚未设置第二步验证", you: "您", seen: "上次进入控制台：{when}", never: "从未进入控制台", locked: "锁定至 {when}",
  reset: "重置", resetOne: "重置 {name}", resetTitle: "重置 {name} 的登录方式？", resetConfirm: "重置登录方式",
  resetEffect: "对方的通行密钥和验证器会失效，并在所有设备上退出登录。对方用邮箱登录后重新设置。所有管理员都会收到邮件。请写明您如何确认了对方身份。",
} as const;
