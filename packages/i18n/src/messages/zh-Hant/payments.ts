// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 商家收款設定與財務頁面。
export const payments = {
  feeChange: { CUSTOMER: "從 {date} 起，您的顧客每單支付 {amount} 的 DJL Order 服務費，您無需多付。", MERCHANT: "從 {date} 起，您每單支付 {amount} 的 DJL Order 服務費，顧客不再支付。", NONE: "從 {date} 起，您的訂單不再收取 DJL Order 服務費。" },
  noStore: "請先完成「您的門市」，再到這裡連結收款。",
  lead: "顧客透過 Stripe 直接付款給您。DJL Order 從不經手您的款項。刷卡手續費（約 2.9% + 30¢）由 Stripe 收取。",
  loading: "正在檢查您的收款設定…",
  status: { label: "刷卡收款", active: "已啟用", pending: "審核中", inactive: "未啟用", none: "未設定" },
  connect: {
    title: "連結收款",
    body: "建立您的 Stripe 帳戶以接受刷卡付款。大約需要 10 分鐘，請準備好企業編號和銀行帳戶資料。",
    action: "連結收款",
  },
  requirements: { title: "Stripe 還需要一些資料", none: "目前沒有待辦事項。" },
  onboarding: { title: "收款帳戶資料", exited: "進度已儲存。隨時可以回來完成。" },
  embedLoading: "正在載入 Stripe…",
  embedFailed: "Stripe 未能載入。請檢查網路連線後重試。",
  mock: {
    title: "測試收款帳戶", badge: "測試模式",
    body: "付款使用 DJL Order 內建的測試處理器，不涉及 Stripe 帳戶或真實款項。",
  },
  errors: {
    stepUp: "為了安全，修改收款設定前請重新登入。", signIn: "重新登入",
    unavailable: "收款功能暫時無法使用。請幾分鐘後再試。",
    failed: "操作沒有成功，沒有任何變更，請重試。",
  },
  finance: {
    figures: {
      title: "您的收入",
      hint: "依您的訂單計算，未扣除 Stripe 刷卡手續費。",
      orders: "已付款訂單",
      failed: "無法載入這些數據。資料沒有遺失，請重試。",
      rows: {
        food: "餐點",
        service: "顧客支付的服務費",
        delivery: "顧客支付的外送費",
        tip: "小費",
        tax: "稅",
        paid: "顧客實付",
        refunded: "已退款",
        fee: "DJL Order 費用",
        feeReturned: "退還給您的 DJL Order 費用",
        net: "您的所得",
      },
    },
    statements: {
      title: "月結單",
      hint: "每筆訂單一行，含 DJL Order 費用和稅。可用 Excel 或 Google Sheets 開啟。",
      none: "有第一筆付款訂單後，這裡會出現月結單。",
      failed: "無法載入月結單，請重試。",
      download: "下載 CSV",
      downloadLabel: "下載 {month} 月結單（CSV）",
    },
    payments: "付款", payouts: "撥款", disputes: "爭議款項",
    mockBody: "連結真實的 Stripe 帳戶後，付款、撥款和爭議款項會顯示在這裡。",
  },
} as const;
