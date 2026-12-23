// 通行密鑰（SEC-014、SEC-015），zh-Hant（自動草稿）。
export const passkeys = {
  title: "您的登入方式", body: "通行密鑰用臉部、指紋或裝置密碼登入，不用等驗證碼，而且只在 DJL Order 有效。",
  signIn: "用通行密鑰登入", use: "使用我的通行密鑰", orCode: "或輸入驗證器應用程式中的驗證碼。", none: "還沒有通行密鑰。", loadFailed: "無法載入您的通行密鑰。",
  add: "新增通行密鑰", addTitle: "新增通行密鑰", addBody: "您的裝置會要求驗證臉部、指紋或密碼。請只在自己的裝置上新增。", create: "建立通行密鑰",
  name: "名稱", nameHint: "方便您區分不同裝置。", used: "上次使用：{date}", added: "新增於 {date}",
  remove: "移除", removeOne: "移除 {name}", removeTitle: "移除 {name}？", removeBody: "它會立即失效。您也可以在裝置的密碼管理中刪除它。",
  again: "要新增通行密鑰，請先重新登入。",
  problem: {
    none: "沒有使用通行密鑰。如果您還沒有，請先用電子郵件登入，再到設定中新增。", canceled: "沒有任何變更。準備好後請重試。", exists: "這台裝置已經有 DJL Order 的通行密鑰。",
    refused: "這個通行密鑰無法使用。請重試，或用其他方式登入。", limit: "您已有 10 個通行密鑰，請先移除一個。", last: "這是您唯一的第二步驗證，請先新增另一個。", failed: "操作未成功，請重試。",
  },
} as const;
