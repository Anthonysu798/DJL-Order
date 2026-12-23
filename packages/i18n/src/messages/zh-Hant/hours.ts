// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 營業時間。
export const hours = {
  title: "營業時間",
  weekly: "每週營業時間", weeklyHint: "只有在這些時間內，顧客和 AI 助理才會看到您正在營業。",
  special: "特殊營業時間", specialHint: "假日和臨時調整。當天以此為準，取代每週營業時間。",
  weekday: { 1: "星期一", 2: "星期二", 3: "星期三", 4: "星期四", 5: "星期五", 6: "星期六", 7: "星期日" },
  closed: "休息", open: "營業", opens: "開店", closes: "打烊", nextDay: "隔天", nextDayNote: "（隔天）", openOn: "{day}營業", opensOn: "{day}開店時間", closesOn: "{day}打烊時間",
  addShift: "新增時段", removeShift: "刪除 {from}–{to}", copyToAll: "複製到每一天", copyToWeekdays: "複製到週一至週五",
  service: { ALL: "自取和外送", PICKUP: "僅限自取", DELIVERY: "僅限外送" },
  addSpecial: "新增特殊營業時間", date: "日期", note: "備註（選填）", closedAllDay: "全天休息", removeSpecial: "刪除 {date}",
  noSpecial: "沒有特殊營業時間。請在這裡加入假日安排，避免顧客白跑一趟。",
  save: "儲存營業時間", saved: "營業時間已儲存", unsaved: "有尚未儲存的變更", discard: "復原變更",
  status: { openNow: "營業中 · {time} 打烊", closedNow: "休息中 · {time} 開店", closedNoNext: "休息中，暫無營業安排" },
  errors: {
    needOne: "請至少新增一個營業時段。", overlap: "{day}：有兩個時段重疊。", sameTimes: "{day}：開店和打烊時間不能相同。",
    specialTimes: "特殊營業時間需要填寫開店和打烊時間，或設為休息。", duplicateDate: "{date} 重複了。",
    conflict: "有其他人修改了營業時間。已載入最新版本，請檢查後重新儲存。",
  },
  stat: "法定假日：加拿大國慶日、勞動節、感恩節等。請預先設定特殊營業時間，避免在休息時收到訂單。",
} as const;
