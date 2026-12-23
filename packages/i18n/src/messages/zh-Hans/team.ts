// zh-Hans: 团队。
export const team = {
  title: "团队",
  members: "成员", membersHint: "可以登录本店后台的人员。", you: "您",
  role: { OWNER: "店主", MANAGER: "经理", STAFF: "员工" },
  roleHint: {
    OWNER: "全部权限，包括结算、协议和移除成员。",
    MANAGER: "菜单、营业时间、设置、$50 以内退款、邀请员工。",
    STAFF: "订单看板、售罄设置、忙碌模式和短暂暂停。",
  },
  allStores: "所有门店", stores: "{count} 家门店", lastActive: "{time} 活跃", neverActive: "尚未登录", pending: "已发送邀请 · {time} 过期",
  invite: { title: "邀请成员", email: "工作邮箱", role: "角色", send: "发送邀请", sent: "已向 {email} 发送邀请",
    hint: "请对方在 72 小时内用这个邮箱登录 DJL Order，即可自动加入。（邀请邮件将在后续版本提供。）", ownerOnly: "只有店主可以邀请经理和店主。" },
  remove: { action: "移除", confirm: "移除 {name}", body: "对方将立即失去本店后台的访问权限。经手的订单仍保留在记录中。",
    lastOwner: "每家店至少需要一位店主。请先将其他人设为店主。" },
  errors: { roleNotAllowed: "您的角色无法进行此操作。", alreadyMember: "此人已在团队中。", invalidEmail: "请输入邮箱，例如 name@restaurant.ca" },
  empty: "目前只有您一人。邀请员工来使用订单看板吧。",
} as const;
