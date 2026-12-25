// 员工后台的通知铃（specs/09 §17）：每种通知的名称，以及列表周围的文字。
export const inbox = {
  kind: {
    STORE_SUBMITTED: "可以审核", EXCEPTION_OPENED: "新问题", CASE_OPENED: "新客服工单", CASE_REPLIED: "顾客已回复",
    SWITCH_ON: "开关已开启", SWITCH_OFF: "开关已关闭", STAFF_GRANTED: "已授予角色", STAFF_ROLE_CHANGED: "角色已更改", STAFF_REVOKED: "角色已收回",
    ROLE_YOURS: "您的角色", FEE_PROPOSED: "有新的费用变更提议",
  },
  store: "一家餐厅", decide: "等待决定", markOne: "标为已读：{title}", more: "显示更早的通知",
  failed: "无法加载通知", failedBody: "请检查网络后重试。",
  unreadMany: "通知，超过 99 条未读", many: "99+",
  emptyBody: "新问题、客服工单、待审核的餐厅，以及开关、费用和员工的变更会显示在这里，保留 30 天。",
} as const;
