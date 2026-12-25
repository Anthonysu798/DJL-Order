// 營運助手的定時部分（specs/09 §9），zh-Hant（自動草稿）。
export const assistantOps = {
  suggestion: {
    title: "助手的建議", note: "由模型根據我們自己的記錄寫成，不含顧客資料。處理前請對照該事項核實。",
    written: "寫於 {time}", stale: "寫下這條建議之後，該事項已有變化。",
    apply: "採用", applyHint: "打開這一步，由您填寫原因。在您確認之前不會傳送任何內容。", applied: "這一步已經執行。",
    dismiss: "略過", dismissed: "已略過建議",
  },
  budget: {
    failed: "本月用量未能載入。請重新整理頁面再試一次。",
    title: "本月用量", used: "已用 {used} / {budget} 個權杖", share: "已用 {percent}%",
    state: { OK: "在額度之內", WARNED: "已超過 80%", STOPPED: "額度已用完" },
    warned: "達到 80% 時，已給每位管理員寄過一次電郵。",
    stopped: "本月結束前不再寫新的建議。本頁的提問仍然可用。如需更多額度，請為 API 和 worker 調高 {name}。",
    written: "{quantity, plural, other {已寫 # 條建議}}", dismissed: "{quantity, plural, other {# 條被略過}}",
    hint: "本頁的提問和異常上的建議合併計算。月份按 UTC 計算。",
  },
  suggests: {
    title: "異常上的建議",
    body: "它每 5 分鐘讀取未解決的異常，並為處理人寫一條建議。它可以讀取該事項、不含顧客資料的訂購、餐廳的狀況，以及我們自己記錄的各服務商數據。",
    cannot: "它沒有任何可以寫入的工具：不能退款、取消、派送、給任何人發訊息或更改開關。每個按鈕都由人來按。",
    record: "每條建議都儲存在執行日誌中，包括權杖數以及是否被略過。",
  },
  mail: {
    admin_assistant_budget: {
      subject: "DJL Order：助手已用掉本月權杖的 {scope}%",
      body: "營運助手已用掉 {key} 可用權杖的 {scope}%。助手頁面上的提問和異常上的建議合併計算。\n\n達到 100% 後，它在本月結束前不再寫建議。提問仍然可用。\n\n如需更多額度，請為 API 和 worker 調高 OPS_ASSISTANT_MONTHLY_TOKENS。控制台的助手頁面會顯示用量。",
    },
  },
} as const;
