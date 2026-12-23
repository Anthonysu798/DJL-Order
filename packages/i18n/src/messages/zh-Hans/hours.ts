// zh-Hans: 营业时间。
export const hours = {
  title: "营业时间",
  weekly: "每周营业时间", weeklyHint: "只有在这些时间内，顾客和 AI 助手才会看到您在营业。",
  special: "特殊营业时间", specialHint: "节假日和临时调整。当天以此为准，替代每周营业时间。",
  weekday: { 1: "星期一", 2: "星期二", 3: "星期三", 4: "星期四", 5: "星期五", 6: "星期六", 7: "星期日" },
  closed: "休息", open: "营业", opens: "开门", closes: "关门", nextDay: "次日", nextDayNote: "（次日）", openOn: "{day}营业", opensOn: "{day}开门时间", closesOn: "{day}关门时间",
  addShift: "添加时段", removeShift: "删除 {from}–{to}", copyToAll: "复制到每天", copyToWeekdays: "复制到周一至周五",
  service: { ALL: "自取和外送", PICKUP: "仅自取", DELIVERY: "仅外送" },
  addSpecial: "添加特殊营业时间", date: "日期", note: "备注（可选）", closedAllDay: "全天休息", removeSpecial: "删除 {date}",
  noSpecial: "没有特殊营业时间。请在这里添加节假日安排，避免顾客白跑一趟。",
  save: "保存营业时间", saved: "营业时间已保存", unsaved: "有未保存的修改", discard: "撤销修改",
  status: { openNow: "营业中 · {time} 关门", closedNow: "休息中 · {time} 开门", closedNoNext: "休息中，暂无营业安排" },
  errors: {
    needOne: "请至少添加一个营业时段。", overlap: "{day}：有两个时段重叠。", sameTimes: "{day}：开门和关门时间不能相同。",
    specialTimes: "特殊营业时间需要填写开门和关门时间，或设为休息。", duplicateDate: "{date} 重复了。",
    conflict: "其他人修改了营业时间。已加载最新版本，请检查后重新保存。",
  },
  stat: "法定节假日：加拿大国庆日、劳动节、感恩节等。请提前设置特殊营业时间，避免休息时收到订单。",
} as const;
