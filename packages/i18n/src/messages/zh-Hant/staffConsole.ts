// 員工後台的框架及隨之新增的頁面（specs/09 §1）。
export const staffConsole = {
  product: "營運", search: "搜尋", build: "版本 {version}",
  menu: { open: "開啟選單", close: "關閉選單", title: "選單" },
  group: { operate: "營運", network: "網絡", money: "資金", control: "控制", records: "紀錄", account: "帳戶" },
  nav: { overview: "總覽", referrals: "推薦與積分", system: "主機狀況" },
  account: { open: "帳戶" },
  notices: {
    title: "通知", unreadCount: "{quantity, plural, other {通知，# 則未讀}}", all: "全部", unread: "未讀", markAll: "全部標為已讀",
    empty: "沒有待處理事項", emptyUnread: "已全部讀完", emptyBody: "未解決的問題、待回覆的個案和待審核的餐廳會顯示在這裡。",
    end: "沒有更多了", urgent: "緊急", review: "可以審核", reply: "待回覆",
  },
  signOut: { failed: "您仍處於登入狀態", failedBody: "登出要求未到達伺服器。請檢查網絡後重試。如果要離開座位，請關閉此瀏覽器。" },
  problem: { body: "此頁面無法載入，沒有任何變更。請重試；如果一直出現，請告知值班工程師。", code: "代碼 {code}" },
  missing: { title: "此網址沒有內容", body: "連結可能已過期，或者它指向的內容您無權開啟。沒有任何變更。", home: "返回總覽" },
  verify: { aside: "網絡上的每一筆訂單、每一間餐廳和每一筆撥款都經由此後台，所以需要驗證兩次。" },
  newBuild: { title: "新版本已就緒。", body: "重新載入即可使用。此頁面上已輸入但未儲存的文字將會遺失。", reload: "重新載入" },
  system: {
    lead: "此 API 程序、所在機器和資料庫。更新於 {time}", scope: "這些數字來自作出回應的 API 實例。每個實例各自統計，重啟後從零開始。",
    figures: {
      cpu: "處理器（此程序）", load: "{quantity, plural, other {負載 {load}，共 # 核}}", memory: "已用記憶體", heap: "堆積已用 {share}",
      requests: "最近一分鐘請求數", errors: "{quantity, plural, other {最近一小時 # 個伺服器錯誤}}", noErrors: "最近一小時沒有伺服器錯誤",
      loop: "事件迴圈延遲", ms: "{quantity} 毫秒", loopSlow: "回應正在變慢", loopFine: "最近一分鐘 99% 的計時器",
    },
    traffic: { title: "每分鐘請求數", hint: "最近一小時，此實例。不含健康檢查。", unit: "個請求", total: "請求", errors: "伺服器錯誤", slow: "耗時一秒以上" },
    capacity: { title: "剩餘空間", hint: "超過九成時變為紅色。", heap: "此程序的堆積", machine: "機器記憶體", disk: "磁碟", connections: "資料庫連線" },
    running: { title: "執行中的版本", version: "提交", started: "啟動時間", uptime: "已執行", runtime: "執行環境", database: "資料庫大小", outbox: "待傳送的工作", outboxOldest: "{quantity}，最早 {age}" },
  },
  overview: {
    when: "{day} · 更新於 {time}", openLive: "開啟即時看板",
    needs: {
      title: "需要人手處理", none: "沒有待處理事項", noneBody: "逾時的問題、未回覆的個案和待審核的餐廳會顯示在這裡。", open: "開啟",
      overdue: "{quantity, plural, other {# 個問題已逾時}}", overdueBody: "在異常頁面中最早的排在最前。",
      unwatched: "{quantity, plural, other {# 間餐廳有訂單但無人看螢幕}}", unwatchedBody: "請在訂單逾時前致電他們。",
      reply: "{quantity, plural, other {# 個個案待回覆}}", replyUrgent: "{quantity} 個標為緊急", replyBody: "顧客最後發言，或尚無人回覆。",
      review: "{quantity, plural, other {# 間餐廳可以審核}}", reviewBody: "每間需兩人批准後才能上線。",
      off: "{quantity, plural, other {# 個開關已關閉}}", offBody: "已關閉的功能顧客無法使用。",
    },
    figures: {
      under: "進行中的訂單", waiting: "等待餐廳接單", deliveries: "配送中", problems: "未解決的問題",
      late: "{quantity} 個延誤", stores: "{quantity, plural, other {來自 # 間餐廳}}", waitingNote: "尚未接單", noCourier: "{quantity} 個沒有外送員", onTime: "沒有延誤", inTime: "沒有逾時",
    },
    stages: { title: "各階段訂單", hint: "所有尚未完成的訂單。", none: "沒有進行中的訂單。" },
    network: { title: "網絡", live: "已上線餐廳", review: "等待審核", busy: "目前有訂單的餐廳", watching: "正在看訂單螢幕", of: "{part} / {whole}" },
  },
} as const;
