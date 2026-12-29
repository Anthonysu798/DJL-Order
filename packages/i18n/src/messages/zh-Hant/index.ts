// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// Vocabulary for Chinese-Canadian readers (Hong Kong / Taiwan backgrounds); keep it short on tablet buttons.
import type { CatalogShape } from "../../translate/index.ts";
import type { Catalog } from "../en-CA/index.ts";
import { admin } from "./admin.ts";
import { auth } from "./auth.ts";
import { hours } from "./hours.ts";
import { menu } from "./menu.ts";
import { settings } from "./settings.ts";
import { onboarding } from "./onboarding.ts";
import { team } from "./team.ts";
import { checkout } from "./checkout.ts";
import { payments } from "./payments.ts";
import { pos } from "./pos.ts";
import { agent } from "./agent.ts";
import { board } from "./board.ts";
import { notify } from "./notify.ts";
import { refund } from "./refund.ts";
import { driver } from "./driver.ts";
import { couriers } from "./couriers.ts";
import { account } from "./account.ts";
import { cards } from "./cards.ts";
import { track } from "./track.ts";
import { tools } from "./tools.ts";
import { incidents } from "./incidents.ts";
import { books } from "./books.ts";
import { connect } from "./connect.ts";
import { safety } from "./safety.ts";
import { passkeys } from "./passkeys.ts";
import { access } from "./access.ts";
import { areas } from "./areas.ts";
import { waitlist, waitlistConsole } from "./waitlist.ts";
import { shop } from "./shop.ts";
import { group } from "./group.ts";
import { growth, growthConsole } from "./growth.ts";
import { landing } from "./landing.ts";
import { legal } from "./legal.ts";
import { staffConsole } from "./staffConsole.ts";
import { inbox } from "./inbox.ts";
import { systemFleet } from "./systemFleet.ts";
import { assistantOps } from "./assistantOps.ts";
import { referralFunnel } from "./referralFunnel.ts";
import { staffSession } from "./staffSession.ts";
// The customer site in the new look: one namespace per screen.
import { frame } from "./frame.ts";
import { feed } from "./feed.ts";
import { find } from "./find.ts";
import { store } from "./store.ts";
import { dish } from "./dish.ts";
import { bag } from "./bag.ts";
import { pay } from "./pay.ts";
import { tracking } from "./tracking.ts";
import { receipt } from "./receipt.ts";
import { help } from "./help.ts";
import { helpChat } from "./helpChat.ts";
import { signin } from "./signin.ts";
import { verify } from "./verify.ts";
import { signup } from "./signup.ts";
import { gate } from "./gate.ts";
import { missing } from "./missing.ts";
import { profile } from "./profile.ts";
import { places } from "./places.ts";
import { wallet } from "./wallet.ts";
import { lang } from "./lang.ts";
import { security } from "./security.ts";
import { alerts } from "./alerts.ts";
import { history } from "./history.ts";
import { credit } from "./credit.ts";
import { groupOrder } from "./groupOrder.ts";
import { chatOrder } from "./chatOrder.ts";
import { plainPages } from "./plainPages.ts";

export const zhHant = {
  common: {
    appName: "DJL Order",
    actions: { save: "儲存", cancel: "取消", close: "關閉", retry: "重試", confirm: "確認", back: "返回", edit: "編輯", delete: "刪除", search: "搜尋", filter: "篩選", clear: "清除", export: "匯出", more: "更多" },
    order: { up: "將{name}上移", down: "將{name}下移", place: "{name}現在是第 {position} 項，共 {quantity} 項" },
    offlinePage: { title: "您已離線", body: "此頁面需要網路。請檢查 Wi-Fi 或行動數據，然後重試。" },
    states: { downloadFailed: "檔案下載失敗。請檢查網路連線，並確認您仍處於登入狀態，然後重試。",
      loading: "載入中…", offline: "網路已中斷。恢復連線後會自動重新連線並同步。", reconnecting: "正在重新連線…",
      errorTitle: "操作沒有成功", errorBody: "沒有任何變更。請重試；如果問題持續發生，請聯絡 DJL Order 客服。", keepTrying: "本頁會自動重試。",
      emptyTitle: "目前沒有內容", saved: "已儲存", comingIn: "此頁面將在 {milestone} 階段完成。", stale: "顯示的是 {time} 的資料，正在重新整理…",
    },
    money: { total: "合計", subtotal: "小計", serviceFee: "服務費", delivery: "外送費", tax: "稅", tip: "小費", discount: "折扣", credit: "DJL 折抵金" },
    messages: "訊息",
    charts: { viewTable: "以表格檢視" },
    machineDrafted: "此語言為機器翻譯，正在審核中。", notFound: { title: "找不到頁面", body: "連結可能已過期或輸入有誤。沒有任何變更。", home: "前往 DJL Order" }, chartSegment: "{label}：{value} {unit}，{share}",
    language: "語言", languageChanged: "已切換為{language}",
  },
  shell: {
    skipToContent: "跳到主要內容",
    nav: {
      label: "主選單", search: "搜尋", groupDaily: "日常", groupManage: "管理", today: "今日", orders: "訂單", menu: "菜單", hours: "營業時間", finance: "財務", team: "團隊", settings: "設定",
      adminLive: "即時", adminStores: "門市", adminExceptions: "異常", adminCapabilities: "功能開關", adminSupport: "客服", adminFees: "費用", adminFinance: "財務",
    },
    collapse: "收合側邊欄", expand: "展開側邊欄",
    store: { switcher: "門市", allStores: "所有門市" },
    period: { label: "時間範圍", today: "今天", last7: "最近 7 天", last30: "最近 30 天" },
    status: { open: "營業中 · 接單中", busy: "忙碌 · 加 {minutes} 分鐘", paused: "暫停接單至 {time}", pausedOpen: "已暫停，等待手動恢復", closed: "已打烊 · {time} 開店", offline: "離線 · 正在重新連線", setup: "設定中 · 未上線", review: "審核中 · 未上線", stopped: "暫不接單" },
    busy: { label: "備餐要多久？", add: "接下來一小時加 {minutes} 分鐘", off: "恢復正常", ending: "忙碌模式將於 {time} 結束。還忙嗎？", renew: "再維持一小時", letEnd: "到時結束" },
    pause: { label: "暫停接新訂單", minutes: "{minutes} 分鐘", day: "今天剩餘時間", resume: "直到我手動恢復" },
    actions: { busy: "忙碌", pause: "暫停", resume: "恢復接單", eightySix: "售完" },
    connection: { live: "即時", stale: "有延遲", down: "已中斷" },
    command: { open: "搜尋或前往…", placeholder: "訂單代碼、品項或頁面", empty: "沒有結果。試試訂單代碼，例如 K7P-2QX。", shortcut: "按 {key} 搜尋", groupPages: "前往", groupActions: "門市", groupOrders: "訂單", openOrder: "開啟訂單 {code}", busyFor: "設為忙碌 {minutes} 分鐘", pauseFor: "暫停接新訂單 {minutes} 分鐘" },
    errors: { roleNotAllowed: "您的角色無權執行此操作，請洽經理。", actionFailed: "操作沒有成功，沒有任何變更。請重試。" },
    preferences: "偏好設定",
    sampleStore: "範例門市",
    account: { signOut: "登出", language: "語言" },
  },
  orders: {
    lanes: { new: "新訂單", preparing: "製作中", ready: "待取餐", outForDelivery: "外送中" },
    fulfillment: { pickup: "自取", delivery: "外送" },
    route: { label: "訂單進度", new: "新訂單", preparing: "製作中", ready: "已備好", pickedUp: "已取餐", onTheWay: "外送中", delivered: "已送達" },
    channel: { chatgpt: "ChatGPT", claude: "Claude", web: "網頁", other: "其他助理" },
    card: { acceptLabel: "剩餘接單時間", items: "{count, plural, one {# 件} other {# 件}}", promised: "{time} 前備好", age: "已等待 {elapsed}", acceptBy: "請在 {elapsed} 內接單" },
    actions: { accept: "接單", acceptWithChanges: "修改後接單", reject: "拒單", markReady: "標示已備好", handOff: "已交付", startPrep: "開始製作" },
    empty: { new: "目前沒有新訂單。新訂單會伴隨提示音出現在這裡。", preparing: "目前沒有製作中的訂單。", ready: "目前沒有待取餐的訂單。", outForDelivery: "目前沒有外送中的訂單。" },
  },
  today: {
    title: "今日",
    notLive: { setupTitle: "您的門市尚未上線", setupBody: "完成設定後提交審核。上線前，顧客和 AI 助理都看不到您的門市。", reviewTitle: "門市審核中", reviewBody: "我們正在核對門市資料。在此期間您仍可編輯菜單和營業時間。", continue: "繼續設定" },
    store: { hours: "今日營業時間", closedToday: "今日休息", special: "特殊營業時間", soldOut: "目前售完", soldOutNone: "所有品項都有供應",
      soldOutCount: "{count} 個品項", draft: "菜單變更", draftNone: "菜單已是最新", draftCount: "{count} 處未發布", manage: "管理" },
    service: { title: "目前出餐", waiting: "等待接單", preparing: "製作中", ready: "待取餐", outForDelivery: "外送中", missed: "今日錯過" },
    figures: "今日數據", loadFailed: "無法載入今日數據。恢復連線後會自動顯示。",
    needsYou: { more: "看板上還有 {count} 張", title: "需要您處理", none: "目前沒有待處理的訂單。新訂單會伴隨提示音出現在這裡和訂單看板上。", openBoard: "開啟訂單看板", waiting: "{count, plural, one {# 張訂單等待接單} other {# 張訂單等待接單}}" },
    kpi: { orders: "訂單", quiet: "今天還沒有訂單。有訂單後，這裡會按小時顯示。", sales: "餐點銷售額", acceptTime: "平均接單時間", acceptance: "接單率", refunds: "退款", net: "實收金額", vsLastWeek: "對比上{day}", refundsLine: "退款 {amount} · 對比上{day} {delta}", netHint: "未扣除刷卡手續費" },
    rating: { title: "顧客評價", hint: "過去一年已完成訂單的評分", of: "分（滿分 5 分），共 {count} 個評分" },
    charts: {
      perHour: "每小時訂單", perHourHint: "今天，門市時間", ordersUnit: "張", lastWeek: "上{day}：{count}",
      channels: "訂單來源", channelsHint: "今日訂單占比",
      acceptTimes: "每張訂單的接單時間", acceptTimesHint: "目標 2 分鐘內", target: "目標 {value}",
      topItems: "熱銷品項", topItemsHint: "依今日數量", missed: "錯過和拒絕的訂單",
      missedNone: "今天沒有錯過的訂單。", reason: { MISSED: "已錯過", REJECTED: "已拒單" },
    },
  },
  auth,
  menu,
  hours,
  settings,
  team,
  onboarding,
  checkout,
  payments,
  pos,
  agent,
  board,
  notify, refund, driver, couriers,
  track,
  admin,
  tools,
  incidents,
  books,
  connect,
  safety,
  passkeys,
  access,
  areas,
  waitlist,
  waitlistConsole,
  shop,
  group, growth, growthConsole,
  landing, legal,
  account, cards, staffConsole,
  inbox,
  systemFleet,
  assistantOps,
  referralFunnel,
  staffSession,
  frame, feed, find, store, dish, bag, pay, tracking, receipt, help, helpChat, signin, verify, signup,
  gate, missing, profile, places, wallet, lang, security, alerts, history, credit, groupOrder, chatOrder, plainPages,
} as const satisfies CatalogShape<Catalog>;
