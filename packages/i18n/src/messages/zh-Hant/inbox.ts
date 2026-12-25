// 員工後台的通知鈴（specs/09 §17）：每種通知的名稱，以及列表周圍的文字。
export const inbox = {
  kind: {
    STORE_SUBMITTED: "可以審核", EXCEPTION_OPENED: "新問題", CASE_OPENED: "新客服個案", CASE_REPLIED: "顧客已回覆",
    SWITCH_ON: "開關已開啟", SWITCH_OFF: "開關已關閉", STAFF_GRANTED: "已授予角色", STAFF_ROLE_CHANGED: "角色已更改", STAFF_REVOKED: "角色已收回",
    ROLE_YOURS: "您的角色", FEE_PROPOSED: "有新的費用變更提議",
  },
  store: "一間餐廳", decide: "等待決定", markOne: "標為已讀：{title}", more: "顯示較早的通知",
  failed: "無法載入通知", failedBody: "請檢查網絡後重試。",
  unreadMany: "通知，超過 99 則未讀", many: "99+",
  emptyBody: "新問題、客服個案、待審核的餐廳，以及開關、費用和員工的變更會顯示在這裡，保留 30 天。",
} as const;
