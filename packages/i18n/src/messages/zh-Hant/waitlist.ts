// 候補名單（EC-003、CASL），zh-Hant（自動草稿）。
export const waitlist = {
  submit: "開通時寄信給我", city: "城市", email: "電子郵件", doneTitle: "已加入名單", lookElsewhere: "看看其他地方",
  customer: {
    title: "讓 DJL Order 來您的城市", lead: "告訴我們您在哪裡。想要的人越多，我們來得越快。", done: "DJL Order 在{place}開通時，我們會寄一封信給您。",
    promise: "DJL Order 在您的城市開通時會寄一封信給您，之後就刪除您的電子郵件地址。沒有其他行銷郵件。",
  },
  restaurant: {
    title: "餐廳註冊已暫停", lead: "我們暫時不接受新餐廳。留下電子郵件，重新開放時我們會通知您。", done: "{place}的餐廳可以註冊時，我們會寄一封信給您。",
    promise: "您所在城市的餐廳可以註冊時，DJL Order 會寄一封信給您，之後就刪除您的電子郵件地址。沒有其他行銷郵件。",
  },
  leave: {
    link: "改變主意了？把電子郵件移出名單", title: "退出候補名單", lead: "請輸入您留下的電子郵件。我們會把它從所有候補名單中刪除，不再寄信。",
    submit: "移出名單", doneTitle: "您已不在名單上", done: "如果這個電子郵件在名單上，我們已將其刪除，您不會收到那封信。您可以隨時重新加入。",
    busy: "現在操作的人很多，請稍後再試。",
  },
  problem: { email: "請輸入類似 name@example.ca 的電子郵件。", city: "請只輸入城市名稱。", province: "請選擇省份。", busy: "正在註冊的人很多，請一分鐘後再試。", failed: "操作未成功，請重試。" },
} as const;

/** Staff console only: customers never download it. */
export const waitlistConsole = {
  search: "搜尋地點", done: "電子郵件正在寄出", gone: "那裡已經沒有人在等了。請重新整理頁面查看最新名單。",
  figures: { customers: "等待中的顧客", restaurants: "等待中的餐廳", places: "有人等待的地點", ready: "現在可以通知的地點" },
  title: "候補名單", CUSTOMER: "顧客", RESTAURANT: "餐廳", waiting: "{quantity} 人在等", since: "自 {date}", live: "{quantity, plural, other {# 家餐廳營業中}}",
  noStores: "那裡還沒有營業的餐廳", signUpOff: "那裡的餐廳註冊已關閉", tell: "通知他們已開通", confirmTitle: "通知{place}的人？",
  effect: "現在會寄信給 {quantity} 人，隨後刪除他們的電子郵件並移出名單。此操作無法復原。",
  empty: "沒有人在等", emptyBody: "在 DJL Order 尚未開通的地方找餐廳的人，可以留下電子郵件。",
} as const;
