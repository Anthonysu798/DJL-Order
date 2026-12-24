// zh-Hant — MACHINE-DRAFTED, not yet reviewed. 團體訂單（03 CART-015）。
import type { CatalogShape } from "../../translate/index.ts";
import type { group as source } from "../en-CA/group.ts";

export const group = {
  host: {
    title: "一起點餐", lead: "分享一個連結，朋友把自己的餐點加進這個購物車，由您統一付款。", start: "一起點餐",
    formTitle: "一起點餐", formLead: "朋友打開連結，輸入名字就能點餐，不需要帳號。", settingsTitle: "團體訂單設定",
    name: "您的名字", nameHint: "朋友會看到。", limit: "每人上限", limitHint: "稅前餐點金額。留空表示不限。", limitInvalid: "請輸入 $1 到 $500 之間的金額，或留空。",
    time: "點餐時間", minutes: "{count, plural, other {# 分鐘}}", hours: "{count, plural, other {# 小時}}", keepTime: "維持不變",
    create: "取得連結", save: "儲存", close: "關閉", link: "給朋友的連結", copy: "複製連結", copied: "連結已複製", copyFailed: "沒有複製成功，請選取連結後手動複製。", share: "分享", qr: "連結 QR 碼",
    linkGone: "連結只顯示一次。如果找不到了，請建立新的。", newLink: "建立新連結",
    until: "朋友可以點到 {time}", closed: "點餐已結束，您可以前往結帳了。", limitIs: "每人最多 {amount}", settings: "設定", stop: "結束點餐", again: "再給 30 分鐘",
    people: "朋友", nobody: "還沒有人加入。", choosing: "還在選", done: "好了", dishes: "{count, plural, =0 {還沒有點餐} other {# 份}}", soldOut: "有餐點售完",
    remove: "移除", removeName: "移除{name}", removeTitle: "移除{name}？", removeBody: "對方的餐點會從購物車移除。在您建立新連結之前，對方仍可用原連結再次加入。", keep: "保留",
    resetTitle: "建立新連結？", resetBody: "舊連結將失效。沒有保留的朋友會離開，他們的餐點也會移除。", resetWho: "保留誰", resetNo: "繼續用舊連結",
    you: "您", dishesOf: "{name}的餐點", waiting: "{count, plural, other {還有 # 位朋友在選。}}",
  },
  friend: {
    metaTitle: "團體訂單", invite: "{organizer}邀請您一起點餐", from: "來自 {store}，由{organizer}統一付款。", name: "您的名字", nameHint: "其他人會看到，也會寫在您的餐袋上。", join: "加入",
    until: "請在 {time} 前選好", limit: "每人最多 {amount}（稅前餐點金額）", limitLeft: "您的餐點：{amount}，上限 {limit}", yours: "您的餐點", yoursTotal: "您的餐點（稅前）", none: "您還沒有點餐。", choose: "從下面的菜單裡選吧。",
    everyone: "所有人", organizer: "發起人", you: "您", nothing: "還沒有點", done: "好了", choosing: "正在選", imDone: "我點好了", imDoneHint: "{organizer}會知道您已點好，您仍然可以修改。",
    menu: "菜單", added: "{name}已加入", loading: "正在開啟團體訂單…",
    closedTitle: "點餐已結束", closedBody: "{organizer}正在完成訂單，您的餐點已包含在內。", payingTitle: "{organizer}正在付款", payingBody: "現在不能修改餐點，頁面會自動更新。",
    orderedTitle: "已下單", orderedReady: "大約 {time} 做好", orderedWait: "正在等待餐廳接單。", notOrderedTitle: "沒有下單", notOrderedBody: "這筆訂單沒有完成，請問問{organizer}。",
    invalidTitle: "這個連結無法使用", invalidBody: "團體訂單可能已經結束，或者有了新連結。請聯絡傳連結給您的人。", browse: "找餐廳", errorTitle: "沒有載入", errorBody: "請檢查網路後重試。", menuFailed: "菜單沒有載入。", stale: "內容可能不是最新，正在重試…",
  },
  errors: {
    name: "請輸入名字，不要包含連結或電話號碼。", taken: "已經有人用這個名字了，請加一個字。", full: "這個團體訂單人數已滿。", limit: "超過了每人上限。", max: "整筆訂單已達到餐廳的上限。", closed: "點餐剛剛結束，沒有任何改動。",
    soldOut: "這道餐點剛剛售完，請另選。", paused: "這家餐廳現在不接單。", rate: "嘗試次數太多，請稍等再試。", offline: "網路已中斷，請恢復連線後重試。", generic: "操作沒有成功，請重試。",
  },
  chat: {
    started: "把 join_url 交給使用者傳給朋友。朋友在該頁面點餐，他們的餐點會出現在 get_cart 的 for_person 下。大家點好後，繼續使用 quote_order。",
    running: "這個購物車已經有團體訂單，連結在開始時已給出。如果找不到了，請加上 new_link: true 再次呼叫，舊連結隨即失效。用 get_cart 查看朋友加的餐點，然後使用 quote_order。",
  },
} as const satisfies CatalogShape<typeof source>;
