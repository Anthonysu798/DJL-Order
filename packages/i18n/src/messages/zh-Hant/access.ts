// 主控台的員工登入頁（09 §1），zh-Hant（自動草稿）。
export const access = {
  search: "搜尋員工", didReset: "登入已重設", figures: { staff: "有員工權限的人", passkey: "已有通行密鑰", bare: "沒有第二步驗證", locked: "目前被鎖定" },
  title: "員工登入", mine: "您的通行密鑰", mineBoth: "您也可以使用驗證器應用程式。", minePasskeys: "建議在第二台裝置上也新增一個，以免遺失電腦後無法登入。",
  staff: "所有有員工權限的人", staffHint: "手機或電腦遺失？請先透過語音或當面確認本人，再重設第二步驗證。",
  passkeys: "{quantity, plural, other {# 個通行密鑰}}", authenticator: "驗證器應用程式", nothing: "尚未設定第二步驗證", you: "您", seen: "上次進入主控台：{when}", never: "從未進入主控台", locked: "鎖定至 {when}",
  reset: "重設", resetOne: "重設 {name}", resetTitle: "重設 {name} 的登入方式？", resetConfirm: "重設登入方式",
  resetEffect: "對方的通行密鑰和驗證器會失效，並在所有裝置上登出。對方用電子郵件登入後重新設定。所有管理員都會收到郵件。請寫明您如何確認了對方身分。",
  ownRole: "您不能更改自己的角色", did: { give: "已授予角色", change: "角色已更改", remove: "角色已移除" },
  role: {
    label: "角色", current: "目前",
    SUPPORT: "處理客服個案和顧客回報。可以取消訂單、辦理小額退款。",
    OPS: "客服能做的都能做，退款額度更高，另外管理門市、地區和候補名單。開關只能關，不能開。",
    FINANCE: "提議費用改動，處理付款問題和退款。不能處理客服個案，也看不到顧客的聯絡方式。",
    ADMIN: "全部權限，包括核准費用、打開開關、隱私請求、稽核記錄和員工角色。",
  },
  give: {
    button: "授予角色", title: "授予員工角色", email: "對方的電子郵件", emailHint: "對方用這個地址登入主控台。", emailWrong: "請輸入完整的電子郵件地址。", confirm: "授予角色",
    effect: "對方用這個地址登入，並先設定第二步驗證，角色才會生效。如果該地址還沒有帳戶，會新建一個。所有管理員都會收到郵件。",
  },
  change: { button: "更改角色", one: "更改角色：{name}", title: "更改 {name} 的角色？", confirm: "更改角色", effect: "新角色從對方下一次點擊起生效。所有管理員都會收到郵件。" },
  remove: {
    button: "移除", one: "移除 {name} 的角色", title: "移除 {name} 的角色？", confirm: "移除角色",
    effect: "對方的角色會被移除，並在所有裝置上登出，員工通行密鑰和驗證器也會刪除。以後可以再次授予角色。所有管理員都會收到郵件。",
  },
  errors: {
    OWN_ROLE: "您不能更改自己的角色。需要另一位管理員來操作。", LAST_ADMIN: "這是唯一的管理員。請先把另一個人設為管理員。", ALREADY_STAFF: "此人已有角色。請在列表中更改。",
    ACCOUNT_NOT_ACTIVE: "該帳戶已被鎖定或正在刪除，無法授予角色。", gone: "此人已不再有員工角色。請重新整理頁面查看最新列表。", email: "這個電子郵件地址未被接受。請檢查後再試。",
  },
} as const;
