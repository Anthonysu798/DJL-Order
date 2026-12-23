// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 團隊。
export const team = {
  title: "團隊",
  members: "成員", membersHint: "可以登入本門市管理後台的人員。", you: "您",
  role: { OWNER: "店主", MANAGER: "經理", STAFF: "員工" },
  roleHint: {
    OWNER: "所有權限，包括撥款、協議和移除成員。",
    MANAGER: "菜單、營業時間、設定、$50 以內的退款、邀請員工。",
    STAFF: "訂單看板、售完設定、忙碌模式和短暫暫停。",
  },
  allStores: "所有門市", stores: "{count} 間門市", lastActive: "{time} 活躍", neverActive: "尚未登入", pending: "已寄出邀請 · {time} 到期",
  invite: { title: "邀請成員", email: "工作電子郵件", role: "角色", send: "寄送邀請", sent: "已向 {email} 寄送邀請",
    hint: "請對方在 72 小時內用這個電子郵件登入 DJL Order，即可自動加入。（邀請郵件將在之後的版本提供。）", ownerOnly: "只有店主可以邀請經理和店主。" },
  remove: { action: "移除", confirm: "移除 {name}", body: "對方將立即失去本門市管理後台的存取權限。經手過的訂單仍會保留在紀錄中。",
    lastOwner: "每間門市至少需要一位店主。請先將其他人設為店主。" },
  errors: { roleNotAllowed: "您的角色無法進行此變更。", alreadyMember: "此人已在團隊中。", invalidEmail: "請輸入電子郵件地址，例如 name@restaurant.ca" },
  empty: "目前只有您一人。邀請員工來使用訂單看板吧。",
} as const;
