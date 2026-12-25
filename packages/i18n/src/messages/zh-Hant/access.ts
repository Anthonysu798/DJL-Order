// 主控台的員工登入頁（09 §1），zh-Hant（自動草稿）。
export const access = {
  search: "搜尋員工", didReset: "登入已重設", figures: { staff: "有員工權限的人", passkey: "已有通行密鑰", bare: "沒有第二步驗證", locked: "目前被鎖定" },
  title: "員工登入", mine: "您的通行密鑰", mineBoth: "您也可以使用驗證器應用程式。", minePasskeys: "建議在第二台裝置上也新增一個，以免遺失電腦後無法登入。",
  staff: "所有有員工權限的人", staffHint: "手機或電腦遺失？請先透過語音或當面確認本人，再重設第二步驗證。",
  passkeys: "{quantity, plural, other {# 個通行密鑰}}", authenticator: "驗證器應用程式", nothing: "尚未設定第二步驗證", you: "您", seen: "上次進入主控台：{when}", never: "從未進入主控台", locked: "鎖定至 {when}",
  reset: "重設", resetOne: "重設 {name}", resetTitle: "重設 {name} 的登入方式？", resetConfirm: "重設登入方式",
  resetEffect: "對方的通行密鑰和驗證器會失效，並在所有裝置上登出。對方用電子郵件登入後重新設定。所有管理員都會收到郵件。請寫明您如何確認了對方身分。",
} as const;
