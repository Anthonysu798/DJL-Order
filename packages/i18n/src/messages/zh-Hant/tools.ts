// Staff tools (specs/09), zh-Hant.
export const tools = {
  nav: { live: "即時", support: "客服", fees: "費用", audit: "稽核記錄", privacy: "隱私" },
  errors: {
    NOTICE_REQUIRED: "請先通知餐廳。生效前須提前 14 天通知。", NOTICE_TOO_LATE: "距生效不足 14 天。請拒絕並提議更晚的日期。", NO_NOTICE_NEEDED: "沒有人多付錢，無需通知。", ALREADY_NOTIFIED: "已通知過餐廳。",
    COSIGN_REQUIRED: "這是您提議的，需由另一個人核准。", FEE_PENDING: "這裡已有一項改動等待決定。", FEE_SCHEDULED: "該時段已安排了其他改動。", FEE_OVER: "這項改動已過期。", DECIDED: "這項改動已有決定。", notFound: "沒有找到，請核對後再試。",
  },
  live: {
    title: "即時", updated: "更新於 {time}", stale: "無法重新整理，以下是 {time} 的資料。", now: "目前訂單", stage: { PLACED: "等待接單", ACCEPTED: "已接單", PREPARING: "製作中", READY: "已做好", OUT_FOR_DELIVERY: "外送中" },
    deliveries: "外送", underWay: "進行中", noCourier: "找不到外送員", late: "延誤", problems: "未處理的問題", noProblems: "沒有未處理的問題。", overdue: "{quantity} 項逾時", off: "已關閉", allOn: "全部開啟。",
    stores: "有訂單的門市", storesHint: "可能需要致電的門市排在最前。接單時間和漏單統計最近兩小時。", noStores: "最近兩小時沒有門市接到訂單。",
    store: "門市", inFlight: "進行中", waiting: "等待接單", accept: "接單時間", missed: "漏單", screen: "接單螢幕", screenOn: "已開啟", screenOff: "無人查看",
    channels: "今日各管道", channelsHint: "從購物車到訂單，自多倫多時間零點起。", channel: "管道", carts: "購物車", checkouts: "付款頁", orders: "訂單", noChannels: "今天還沒有購物車。",
  },
  support: {
    title: "客服", views: { ACTIVE: "未處理", LIVE_ORDERS: "訂單進行中", WAITING_MERCHANT: "等待餐廳", WAITING_CUSTOMER: "等待顧客", DONE: "已關閉" }, kind: "類型", allKinds: "全部類型",
    category: { MISSING_ITEM: "少了東西", WRONG_ITEM: "送錯餐點", QUALITY: "餐點品質", LATE: "延誤", NOT_DELIVERED: "未送達", PAYMENT: "付款", ACCOUNT: "帳戶", ALLERGY: "過敏反應", SAFETY: "司機安全", OTHER: "其他" },
    status: { OPEN: "未處理", WAITING_CUSTOMER: "等待顧客", WAITING_MERCHANT: "等待餐廳", RESOLVED: "已關閉", CLOSED: "已關閉" },
    urgent: "緊急", needsReply: "需要回覆", empty: "這裡沒有個案", emptyBody: "顧客和司機回報的問題會顯示在這裡。", opened: "建立於 {time}", noStore: "無門市", back: "全部個案", reported: "對方的描述", photo: "顧客的照片 {number}", noWords: "沒有留言。", conversation: "對話",
    thread: { CUSTOMER: "顧客", RESTAURANT: "餐廳", INTERNAL: "內部備註" },
    threadHint: { CUSTOMER: "會透過電子郵件寄給顧客，並顯示在其訂單頁。", RESTAURANT: "會透過電子郵件寄給店主，並顯示在訂單看板。", INTERNAL: "只有 DJL Order 員工能看到。" },
    write: { CUSTOMER: "給顧客的留言", RESTAURANT: "給餐廳的留言", INTERNAL: "備註" }, send: { CUSTOMER: "傳送給顧客", RESTAURANT: "傳送給餐廳", INTERNAL: "儲存備註" },
    noMessages: "暫無內容。", you: "您", staff: "DJL Order 員工", customer: "顧客", noCustomerThread: "這是司機對該顧客的回報，不能讓顧客知道，因此無法在這裡給顧客留言。", closedThread: "個案已關閉，重新開啟後才能留言。", noOrderThread: "這個個案與訂單無關，沒有可聯絡的對象。",
    name: "名字", email: "電子郵件", phone: "電話", orders: "訂單數", refunds: "90 天內退款", unknown: "未提供", masked: "完整聯絡方式在訂單頁查看。",
    take: "由我處理", close: "關閉個案", reopen: "重新開啟", closeTitle: "關閉這個個案？", closeEffect: "異常清單中對應的事項也會關閉。如果顧客再次留言，兩者都會重新開啟。", reopenTitle: "重新開啟這個個案？", reopenEffect: "它會回到未處理清單和異常清單。",
  },
  fees: {
    title: "費用", lead: "DJL Order 每單收取的服務費。無論訂單來自哪個應用程式，費用都一樣。", current: "目前及已安排", everywhere: "預設", everywhereHint: "新門市從預設費用開始。已簽協議的門市保留自己的條款，需單獨更改。", same: "{count, plural, other {# 家門市與預設相同}}", payer: { CUSTOMER: "顧客支付", MERCHANT: "餐廳支付", NONE: "免服務費" }, from: "從 {from} 起", between: "{from} 至 {to}", noCurrent: "尚未設定費用。",
    propose: "提議改動", pending: "等待決定", nonePending: "沒有待決定的改動。", decided: "已決定", status: { APPROVED: "已核准", REJECTED: "已拒絕" },
    notice: "{count, plural, other {須在生效前 14 天通知 # 家門市。}}", told: "已於 {time} 通知餐廳。", noNotice: "沒有人多付錢，無需通知。", mine: "這是您提議的，需由另一個人核准。", notify: "通知餐廳", approve: "核准", reject: "拒絕", takeBack: "撤回",
    confirm: { notify: "通知餐廳？", approve: "核准這項費用？", reject: "放棄這項改動？" },
    effect: { notify: "每位店主會收到電子郵件，並在後台看到新費用。", approve: "從生效日起，新報價使用此費用。已向顧客顯示的價格仍用舊費用。", reject: "一切照舊。如果已通知餐廳，他們會收到取消郵件。" },
    formTitle: "提議費用改動", formEffect: "需由您以外的管理員核准後才會生效。", where: "範圍", oneStore: "單個門市", who: "由誰支付", amount: "每單費用（加元）", amountHint: "最高 5.00。", amountWrong: "請輸入 0.01 至 5.00 之間的金額。",
    starts: "首日", startsHint: "如果有人要多付錢，請選擇至少 15 天後的日期。", startsWrong: "請選擇今天或以後的日期。", ends: "最後一天（選填）", endsHint: "之後費用恢復原樣。", endsWrong: "最後一天不能早於首日。", submit: "提交核准",
  },
  audit: {
    title: "稽核記錄", lead: "員工做過的所有改動，最新的在前。查看此頁不會改變任何內容；下載會被記錄。", action: "操作開頭", actionHint: "例如 store 或 fee.approve", target: "對象開頭", targetHint: "ID，或 order 等類型", actor: "人員開頭", actorHint: "對方的電子郵件",
    find: "搜尋", export: "下載 CSV", empty: "沒有符合的記錄", emptyBody: "請嘗試更短的詞。", older: "更早", newest: "回到最新", system: "DJL Order", show: "改動內容", before: "改動前", after: "改動後", request: "請求 {id}", nothing: "沒有記錄。",
  },
  privacy: {
    title: "隱私", lead: "任何人都可以索取自己的資料副本或申請刪除帳戶，均須在 30 天內完成。", kind: { ACCESS: "資料副本", PORTABILITY: "資料轉移", CORRECTION: "更正", DELETION: "刪除帳戶" },
    status: { RECEIVED: "已收到", VERIFIED: "已核實", IN_PROGRESS: "處理中", COMPLETED: "已完成", REJECTED: "已拒絕" }, due: "截止 {date}", overdue: "已逾期，截止日為 {date}", finished: "完成於 {date}", erased: "資料已刪除",
    waiting: { HAS_ROLE: "等待中：此人仍在餐廳或 DJL Order 任職。", ACTIVE_ORDER: "等待中：仍有訂單進行中。", RECENT_ORDER: "等待中：最後一筆訂單結束不足一週。", UNSETTLED: "等待中：仍有退款或問題回報未處理。" }, automatic: "DJL Order 很快會自動刪除此帳戶。",
    empty: "沒有申請", emptyBody: "透過電子郵件收到的申請也請加到這裡。", add: "新增申請", addTitle: "有人索取自己的資料", addEffect: "請先確認郵件來自該帳戶的電子郵件地址。", email: "帳戶電子郵件", emailWrong: "請輸入完整的電子郵件地址。", addConfirm: "新增申請",
    show: "取得其資料", showTitle: "取得此人的資料？", showEffect: "您將看到 DJL Order 保存的關於此人的全部資料。此操作會被記錄。", complete: "標記為已寄出", completeTitle: "副本已寄出了嗎？", completeEffect: "會關閉此申請。請先把檔案寄到該帳戶的電子郵件。", reject: "拒絕", rejectTitle: "拒絕此申請？", rejectEffect: "請寫明原因。對方可以向隱私專員投訴。",
    copyTitle: "此申請的資料", once: "只顯示一次，離開頁面前請儲存。", download: "下載檔案", print: "列印或存為 PDF", hide: "隱藏",
  },
  store: {
    joined: { title: "加入方式", hint: "兩家同樣好的餐廳，直接加入的排在前面。任何餐廳都不能花錢改變這一點。", DIRECT: "直接加入", PARTNER: "透過合作夥伴加入", change: "更改", confirm: "更改 {store} 的加入方式？", effect: { DIRECT: "與其他餐廳同樣好時，它會排在前面。", PARTNER: "它會排在同樣好的直接加入的餐廳之後。" } },
    cause: "原因類別", causes: { FOOD_SAFETY: "食品安全", OTHER: "其他" }, foodSafety: "店主會收到緊急郵件，沒人接的訂單會取消且不收費。隨後請查看最近 7 天的每個訂單：名單會顯示在此頁。解除停業需要兩個人。",
  },
} as const;
