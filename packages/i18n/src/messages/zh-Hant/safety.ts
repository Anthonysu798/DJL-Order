// Food-safety stops and permits (specs/09 §2, 05 §5, EC-243–245): the restaurant's red button and its papers, and our staff's side.
export const safety = {
  stop: {
    button: "食品安全停業", title: "因食品安全停止所有訂單？",
    body: "新訂單會立即停止。您還沒接的訂單會取消，不會向任何人收費。只有 DJL Order 能重新開啟您的餐廳，我們會打電話給您。",
    since: "從什麼時候起食物可能有問題？", range: { HOUR: "最近 1 小時", DAY: "最近 24 小時", WEEK: "最近 7 天" },
    note: "發生了什麼", noteHint: "至少 10 個字。只有 DJL Order 員工能看到。", confirm: "停止所有訂單", failed: "餐廳沒有停下來，請重試。還是不行？請先暫停餐廳，並致電 DJL Order 客服。", reachUs: "聯絡我們", holdBack: "請不要交出這個訂單。這裡的訂單已停止。",
    stopped: "{store} 自 {time} 起因食品安全停業。請不要再出售有問題的食物。DJL Order 會致電給您並重新開啟餐廳。",
  },
  /** On every dashboard page while the store looks open but gets no orders (EC-242, EC-245). */
  off: { title: "{store} 目前收不到訂單。", FOOD_PERMIT: "我們沒有這家餐廳的有效食品執照。", AREA_CLOSED: "DJL Order 目前在您的地區暫停服務。", send: "提交執照" },
  permit: {
    title: "執照和保險", body: "DJL Order 核對後您才能開始銷售。到期前 30 天、7 天和最後一天，我們會發郵件提醒您。",
    kind: { FOOD_PREMISES: "食品執照", DRIVER_INSURANCE: "自有司機的保險" },
    why: { FOOD_PREMISES: "沒有有效執照，就不會有新訂單。", DRIVER_INSURANCE: "沒有保險，就不提供自有司機外送。自取照常。" },
    until: "有效期至 {date}", ended: "已於 {date} 到期", missing: "還沒有提交", waiting: "正在核對", newer: "正在核對新的一份", refused: "我們無法接受：{note}",
    send: "提交", renew: "提交新的", ownerOnly: "只有店主可以提交。", loadFailed: "無法載入您的證件。",
    formTitle: { FOOD_PREMISES: "您的食品執照", DRIVER_INSURANCE: "您司機的保險" },
    number: "證件上的號碼", issuer: "簽發機構", issuerHint: "例如多倫多市政府，或您的保險公司。", expires: "最後有效日", submit: "提交核對", sent: "已提交。我們會核對，有問題會發郵件給您。",
    errors: { past: "這份證件已經到期。", waiting: "您上次提交的還在核對中。", unsafe: "請只用普通文字和數字，不要放連結。", invalid: "請檢查號碼、簽發機構和日期。" },
  },
  staff: {
    title: "食品安全停業", body: "所有停業都關閉後，餐廳才能恢復銷售。每一次都要給每個訂單記錄結果，並由兩個人確認。", another: "再開始一次停業",
    startTitle: "開始食品安全停業？", startEffect: "新訂單停止，沒人接的訂單取消且不收費，店主會收到緊急郵件。",
    by: { RESTAURANT: "由餐廳發起", STAFF: "由 DJL Order 發起" }, since: "{time} 之後的訂單", progress: "已查看 {reviewed} / {affected} 個訂單",
    orders: "可能受影響的訂單", ordersHint: "請致電這些顧客。打開訂單可以看到聯絡方式。", none: "這段時間沒有訂單。", more: "顯示更多", loadFailed: "訂單沒有載入。",
    reported: "反映過問題", outcome: "{code} 的結果", outcomes: { NONE: "還沒查看", CONTACTED: "已聯絡到顧客", NO_ANSWER: "沒人接聽", NOT_AFFECTED: "不受影響" },
    clear: "已恢復安全", clearTitle: "可以安全地恢復銷售了嗎？", clearEffect: "請寫下判斷依據。之後要由另一個人關閉這次停業。",
    cleared: "{time} 確認安全：{note}", needSecond: "您已確認安全。要由另一個人來關閉。", close: "關閉停業", closeTitle: "關閉這次停業？", closeEffect: "如果這是最後一次停業，而且所有檢查都通過，餐廳會立即上線。",
    waiting: "被扣下、等待決定的訂單", waitingHint: "請取消訂單並退款；如果食物是安全的，請在異常清單裡關閉它的項目並寫明原因：停業解除後訂單會繼續。", toItems: "前往異常清單",
    blocked: "停業已結束，但餐廳仍未恢復。店主已收到郵件。還缺：", canReinstate: "沒有未關閉的停業，所有檢查都已通過。您可以恢復這家餐廳。",
    stillStopped: "沒有未關閉的停業。請先補齊缺少的內容，再恢復餐廳。",
  },
  review: {
    title: "執照和保險", none: "還沒有提交。", issuer: "由 {issuer} 簽發", verify: "核對無誤", reject: "拒絕", verifyTitle: "這份證件有效嗎？", rejectTitle: "拒絕這份證件？",
    verifyEffect: "請先向簽發機構核對號碼。確認後立即生效，並取代舊的一份。", rejectEffect: "店主會透過郵件收到您的說明，並可以重新提交。",
  },
} as const;
