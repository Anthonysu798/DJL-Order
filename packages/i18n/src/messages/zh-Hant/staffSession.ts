// 員工後台工作階段的結束（specs/09 §1）：結束前幾分鐘的提示，以及之後登入頁上的說明。
export const staffSession = {
  idle: { title: "您即將被登出。", body: "後台已有一段時間沒有使用。為了安全，將在 {count, plural, other {# 分鐘}}後自動登出。" },
  limit: { title: "此工作階段即將結束。", body: "後台工作階段最長 8 小時。此工作階段將在 {count, plural, other {# 分鐘}}後結束。請完成手邊的操作，然後重新登入。" },
  over: { title: "此工作階段已結束。", body: "請重新登入以繼續。此頁面上已輸入但未儲存的內容不會保留。" },
  stay: "保持登入", signIn: "重新登入",
  stayFailed: "請求未能到達伺服器", stayFailedBody: "時間到了您仍可能被登出。請檢查網路連線後重試。",
  ended: { title: "您已被登出。", body: "您的工作階段已結束。請重新登入以繼續。" },
} as const;
