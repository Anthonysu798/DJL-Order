// 開放與關閉地區（specs/09 §3.4）。
export const areas = {
  provinces: "省和地區", didOpen: "地區已開放", didClose: "地區已關閉", didSave: "地區已儲存", didTick: "已勾選", didUntick: "已撤回勾選",
  figures: { open: "已開放的省", listed: "{quantity, plural, other {其中 # 個僅開放所選城市}}", closed: "已關閉的省", stores: "已開放省份內的餐廳" },
  title: "地區", lead: "只有開放的地區可以下單。關閉後，當地餐廳會隱藏，也不能新增購物車或付款。已下的訂單、退款和客服照常進行。",
  closeOnly: "您的角色可以關閉地區，開放需要管理員操作。", open: "開放", closed: "關閉", listed: "僅開放所選城市",
  province: {
    AB: "亞伯達省", BC: "卑詩省", MB: "曼尼托巴省", NB: "新不倫瑞克省", NL: "紐芬蘭與拉布拉多省", NS: "新斯科細亞省", NT: "西北地區", NU: "努納武特地區", ON: "安大略省",
    PE: "愛德華王子島省", QC: "魁北克省", SK: "薩斯喀徹溫省", YT: "育空地區",
  },
  stores: "{count, plural, =0 {沒有餐廳} other {# 家餐廳}}", changed: "{who} 於 {time} 變更：{reason}", nobody: "DJL Order", change: "變更", details: "{place}詳情",
  checklist: "開放前須完成", checkNote: "取得書面確認後再勾選。", done: "{who}，{time}", tick: "勾選", untick: "撤回", tickTitle: "為{place}勾選此項？", untickTitle: "為{place}撤回此項？",
  tickEffect: "您的姓名和時間會留下紀錄。請在下方寫明書面確認放在哪裡。", untickEffect: "重新勾選之前，該地區不能再開放。", closeFirst: "請先關閉{place}，再撤回勾選。",
  check: {
    LEGAL: "律師已確認", TAX: "會計師已確認稅務", CITY_LICENCE: "已核對市政執照", FOOD_ROLE: "已釐清我們在當地的食品銷售方身分",
    QC_BILLING: "經認證的餐廳開票已透過 POS 正常運作", QC_FRENCH: "所有內容均有法文", QC_PRIVACY: "隱私影響評估已完成",
  },
  taxUnconfirmed: "省稅尚未確認。目前當地餐食只收 GST。",
  cities: "城市", noCities: "當地還沒有餐廳，也沒有單獨設定的城市。", follows: "跟隨全省設定", waits: "全省開放後隨之開放", addCity: "設定其他城市", city: "城市",
  cityTitle: "設定{place}的城市", newState: "變更為",
  choice: { OPEN_ALL: "開放，包括所有城市", OPEN_LISTED: "開放，僅限我選擇的城市", CLOSED: "關閉", OPEN_ALL_NOTE: "仍可單獨關閉某個城市。", OPEN_LISTED_NOTE: "每個城市都保持關閉，直到您按名稱開放。" },
  cityChoice: { OPEN: "開放", CLOSED: "關閉" },
  partOf: "這裡屬於 {city}。變更會用於整個 {city}。", missing: "請先勾選：{list}",
  impact: "這會改變 {stores} 家餐廳對顧客的顯示，涉及 {carts} 個未結帳的購物車。", impactNone: "沒有餐廳會因此顯示或隱藏。", impactLoading: "正在統計餐廳…", impactFailed: "無法統計受影響的餐廳，暫時不能更改。", cityShort: "請輸入城市名稱，至少 2 個字。",
  confirmOpen: "立即開放", confirmClose: "立即關閉", save: "儲存",
  signUp: { closed: "DJL Order 尚未在{city}開放。您可以先完成設定，我們會保留，但要等當地開放後餐廳才能上線。", waitlist: "開放時寄信通知我" },
} as const;
