// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 門市設定。
export const settings = {
  title: "設定",
  profile: { title: "門市資料", hint: "顧客和 AI 助理看到的門市資訊。", name: "門市名稱", description: "簡介",
    descriptionHint: "最多 300 字。不能包含連結、電話號碼或促銷訊息。", pickup: "取餐說明", pickupHint: "告訴顧客在哪裡取餐，例如「櫃檯在最裡面，請按鈴。」",
    cuisine: "料理類型", cuisineHint: "最多選 5 個。", phone: "門市電話", phoneHint: "司機和 DJL Order 會撥打此號碼。更換後需要重新驗證。", phoneOwner: "只有店主可以更改此號碼。" },
  devices: { title: "接單螢幕", body: "所有開啟「今日」或訂單看板的螢幕。如果新訂單到來時沒有開啟的螢幕，我們會傳簡訊。", none: "還沒有螢幕。在平板上開啟訂單看板，它就會出現在這裡。", setUp: "把此螢幕設為門市平板", tablet: "門市平板", receiving: "正在接收訂單", onShift: "當班中", lastSeen: "上次上線：{when}", never: "從未開啟", remove: "移除", removeOne: "移除 {name}", removeTitle: "要移除 {name} 嗎？", removeBody: "門市平板會立即登出。其他螢幕只會從清單中移除；要取消某人的權限，請修改團隊。", setUpTitle: "把此螢幕用作門市平板嗎？", setUpBody: "您將在此處登出。之後，此螢幕可以處理 {store} 的訂單和售完商品，但不能處理菜單、團隊、收款或設定。如果遺失，請在這裡移除。", setUpConfirm: "設定門市平板", loadFailed: "無法載入螢幕清單。" },
  delivery: { title: "外送", body: "變更只影響新訂單，已下的訂單不變。", loadFailed: "無法載入外送設定。", save: "儲存外送設定", saved: "外送設定已儲存", needOne: "自取和外送至少要開啟一項，顧客才能下單。" },
  alerts: { title: "簡訊提醒", body: "有訂單等待接單、漏單或門市自動暫停時，我們會傳簡訊給這些號碼。", none: "還沒有號碼，簡訊會傳到門市電話。",
    label: "手機號碼", add: "新增號碼", added: "我們會傳簡訊給末四碼 {last4}。", remove: "移除", removeOne: "移除末四碼 {last4}", removed: "末四碼 {last4} 不會再收到簡訊。",
    codeHint: "請輸入傳送到末四碼 {last4} 的 6 位數驗證碼。", check: "確認號碼", already: "這個號碼已經在接收簡訊了。",
    loadFailed: "無法載入號碼。" },
  ordering: { title: "接單", hint: "訂單如何送達以及需要多久。", prep: "一般備餐時間", prepUnit: "分鐘", prepLabel: "一般備餐時間（分鐘）",
    accept: "接單時限", acceptHint: "如果逾時無人接單，訂單會被取消，顧客不會被扣款。", acceptUnit: "秒",
    minOrder: "最低訂購金額", minOrderHint: "稅費前的金額。填 $0 表示不設下限。", pickupOn: "接受自取訂單" },
  readOnly: { title: "由 DJL Order 管理", status: "門市狀態", timezone: "時區", source: "訂單傳送至", sourceDirect: "本管理後台", sourcePos: "您的 Square POS", location: "位置" },
  save: "儲存變更", saved: "設定已儲存", unsaved: "有尚未儲存的變更", discard: "復原變更",
  errors: { conflict: "有其他人修改了設定。已載入最新版本，請檢查後重新儲存。", unsafe: "請刪除文字中的連結、聯絡方式或指令。", invalid: "請檢查標示的欄位。" },
  cuisineTag: {
    bubble_tea: "珍珠奶茶", cafe: "咖啡店", bakery: "烘焙坊", chinese: "中式料理", cantonese: "粵菜", sichuan: "川菜", taiwanese: "台灣菜",
    japanese: "日式料理", sushi: "壽司", ramen: "拉麵", korean: "韓式料理", vietnamese: "越南菜", thai: "泰國菜", indian: "印度菜", filipino: "菲律賓菜",
    pizza: "披薩", burgers: "漢堡", poutine: "肉汁薯條", mexican: "墨西哥菜", middle_eastern: "中東菜", italian: "意大利菜", desserts: "甜點",
    vegetarian: "素食", breakfast: "早餐", noodles: "麵食", dumplings: "餃子", hot_pot: "火鍋", bbq: "燒烤", seafood: "海鮮", sandwiches: "三明治",
  },
} as const;
