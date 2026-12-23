// 通行密钥（SEC-014、SEC-015），zh-Hans。
export const passkeys = {
  title: "您的登录方式", body: "通行密钥用面容、指纹或设备密码登录，不用等验证码，而且只在 DJL Order 有效。",
  signIn: "用通行密钥登录", use: "使用我的通行密钥", orCode: "或输入验证器应用中的验证码。", none: "还没有通行密钥。", loadFailed: "无法加载您的通行密钥。",
  add: "添加通行密钥", addTitle: "添加通行密钥", addBody: "您的设备会要求验证面容、指纹或密码。请只在自己的设备上添加。", create: "创建通行密钥",
  name: "名称", nameHint: "方便您区分不同设备。", used: "上次使用：{date}", added: "添加于 {date}",
  remove: "移除", removeOne: "移除 {name}", removeTitle: "移除 {name}？", removeBody: "它会立即失效。您也可以在设备的密码管理中删除它。",
  again: "要添加通行密钥，请先重新登录。",
  problem: {
    none: "没有使用通行密钥。如果您还没有，请先用邮箱登录，再到设置中添加。", canceled: "没有任何更改。准备好后请重试。", exists: "这台设备已经有 DJL Order 的通行密钥。",
    refused: "这个通行密钥无法使用。请重试，或用其他方式登录。", limit: "您已有 10 个通行密钥，请先移除一个。", last: "这是您唯一的第二步验证，请先添加另一个。", failed: "操作未成功，请重试。",
  },
} as const;
