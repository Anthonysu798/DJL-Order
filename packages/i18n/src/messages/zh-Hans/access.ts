// 控制台的员工登录页（09 §1），zh-Hans。
export const access = {
  search: "搜索员工", didReset: "登录已重置", figures: { staff: "有员工权限的人", passkey: "已有通行密钥", bare: "没有第二步验证", locked: "目前被锁定" },
  title: "员工登录", mine: "您的通行密钥", mineBoth: "您也可以使用验证器应用。", minePasskeys: "建议在第二台设备上也添加一个，以免丢失电脑后无法登录。",
  staff: "所有有员工权限的人", staffHint: "手机或电脑丢了？请先通过语音或当面确认本人，再重置第二步验证。",
  passkeys: "{quantity, plural, other {# 个通行密钥}}", authenticator: "验证器应用", nothing: "尚未设置第二步验证", you: "您", seen: "上次进入控制台：{when}", never: "从未进入控制台", locked: "锁定至 {when}",
  reset: "重置", resetOne: "重置 {name}", resetTitle: "重置 {name} 的登录方式？", resetConfirm: "重置登录方式",
  resetEffect: "对方的通行密钥和验证器会失效，并在所有设备上退出登录。对方用邮箱登录后重新设置。所有管理员都会收到邮件。请写明您如何确认了对方身份。",
  ownRole: "您不能更改自己的角色", did: { give: "已授予角色", change: "角色已更改", remove: "角色已移除" },
  role: {
    label: "角色", current: "当前",
    SUPPORT: "处理客服个案和顾客反馈。可以取消订单、办理小额退款。",
    OPS: "客服能做的都能做，退款额度更高，另外管理门店、地区和候补名单。开关只能关，不能开。",
    FINANCE: "提议费用改动，处理付款问题和退款。不能处理客服个案，也看不到顾客的联系方式。",
    ADMIN: "全部权限，包括批准费用、打开开关、隐私请求、审计日志和员工角色。",
  },
  give: {
    button: "授予角色", title: "授予员工角色", email: "对方的邮箱", emailHint: "对方用这个地址登录控制台。", emailWrong: "请输入完整的邮箱地址。", confirm: "授予角色",
    effect: "对方用这个地址登录，并先设置第二步验证，角色才会生效。如果该地址还没有账户，会新建一个。所有管理员都会收到邮件。",
  },
  change: { button: "更改角色", one: "更改角色：{name}", title: "更改 {name} 的角色？", confirm: "更改角色", effect: "新角色从对方下一次点击起生效。所有管理员都会收到邮件。" },
  remove: {
    button: "移除", one: "移除 {name} 的角色", title: "移除 {name} 的角色？", confirm: "移除角色",
    effect: "对方的角色会被移除，并在所有设备上退出登录，员工通行密钥和验证器也会删除。以后可以再次授予角色。所有管理员都会收到邮件。",
  },
  errors: {
    OWN_ROLE: "您不能更改自己的角色。需要另一位管理员来操作。", LAST_ADMIN: "这是唯一的管理员。请先把另一个人设为管理员。", ALREADY_STAFF: "此人已有角色。请在列表中更改。",
    ACCOUNT_NOT_ACTIVE: "该账户已被锁定或正在删除，无法授予角色。", gone: "此人已不再有员工角色。请刷新页面查看最新列表。", email: "这个邮箱地址未被接受。请检查后重试。",
  },
} as const;
