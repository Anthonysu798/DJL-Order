// zh-Hans (简体中文). Reviewed vocabulary for restaurant staff; keep it short on tablet buttons.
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

export const zhHans = {
  common: {
    appName: "DJL Order",
    actions: { save: "保存", cancel: "取消", close: "关闭", retry: "重试", confirm: "确认", back: "返回", edit: "编辑", delete: "删除", search: "搜索", filter: "筛选", clear: "清除", export: "导出", more: "更多" },
    order: { up: "将{name}上移", down: "将{name}下移", place: "{name}现在是第 {position} 项，共 {quantity} 项" },
    offlinePage: { title: "您已离线", body: "此页面需要网络。请检查 Wi-Fi 或移动数据，然后重试。" },
    states: { downloadFailed: "文件下载失败。请检查网络连接，并确认您仍处于登录状态，然后重试。",
      loading: "加载中…", offline: "网络已断开。恢复后会自动重新连接并同步。", reconnecting: "正在重新连接…",
      errorTitle: "操作没有成功", errorBody: "没有任何更改。请重试；如果一直出现，请联系 DJL Order 客服。", keepTrying: "本页会自动重试。",
      emptyTitle: "暂无内容", saved: "已保存", comingIn: "此页面将在 {milestone} 阶段完成。", stale: "显示的是 {time} 的数据，正在刷新…",
    },
    money: { total: "合计", subtotal: "小计", serviceFee: "服务费", delivery: "配送费", tax: "税", tip: "小费", discount: "折扣", credit: "DJL 抵扣金" },
    messages: "消息",
    charts: { viewTable: "以表格查看" },
    machineDrafted: "此语言为机器翻译，正在审核中。", notFound: { title: "找不到页面", body: "链接可能已过期或输入有误。没有任何更改。", home: "前往 DJL Order" }, chartSegment: "{label}：{value} {unit}，{share}",
    language: "语言", languageChanged: "已切换为{language}",
  },
  shell: {
    skipToContent: "跳到主要内容",
    nav: {
      label: "主导航", search: "搜索", groupDaily: "日常", groupManage: "管理", today: "今日", orders: "订单", menu: "菜单", hours: "营业时间", finance: "财务", team: "团队", settings: "设置",
      adminLive: "实时", adminStores: "门店", adminExceptions: "异常", adminCapabilities: "开关", adminSupport: "客服", adminFees: "费用", adminFinance: "财务",
    },
    collapse: "收起侧栏", expand: "展开侧栏",
    store: { switcher: "门店", allStores: "全部门店" },
    period: { label: "时间范围", today: "今天", last7: "近 7 天", last30: "近 30 天" },
    status: { open: "营业中 · 接单中", busy: "繁忙 · 加 {minutes} 分钟", paused: "暂停接单至 {time}", pausedOpen: "已暂停，等待手动恢复", closed: "已打烊 · {time} 开门", offline: "离线 · 正在重连", setup: "设置中 · 未上线", review: "审核中 · 未上线", stopped: "暂不接单" },
    busy: { label: "出餐要多久？", add: "接下来一小时加 {minutes} 分钟", off: "恢复正常", ending: "繁忙模式将于 {time} 结束。还忙吗？", renew: "再保持一小时", letEnd: "到时结束" },
    pause: { label: "暂停接新订单", minutes: "{minutes} 分钟", day: "今天剩余时间", resume: "直到我手动恢复" },
    actions: { busy: "繁忙", pause: "暂停", resume: "恢复接单", eightySix: "售罄" },
    connection: { live: "实时", stale: "有延迟", down: "已断开" },
    command: { open: "搜索或跳转…", placeholder: "订单号、菜品或页面", empty: "没有结果。试试订单号，例如 K7P-2QX。", shortcut: "按 {key} 搜索", groupPages: "前往", groupActions: "门店", groupOrders: "订单", openOrder: "打开订单 {code}", busyFor: "设为繁忙 {minutes} 分钟", pauseFor: "暂停接单 {minutes} 分钟" },
    errors: { roleNotAllowed: "您的角色无权执行此操作，请联系经理。", actionFailed: "操作没有成功，没有任何更改。请重试。" },
    preferences: "偏好设置",
    sampleStore: "示例门店",
    account: { signOut: "退出登录", language: "语言" },
  },
  orders: {
    lanes: { new: "新订单", preparing: "制作中", ready: "待取餐", outForDelivery: "配送中" },
    fulfillment: { pickup: "自取", delivery: "配送" },
    route: { label: "订单进度", new: "新订单", preparing: "制作中", ready: "已做好", pickedUp: "已取餐", onTheWay: "配送中", delivered: "已送达" },
    channel: { chatgpt: "ChatGPT", claude: "Claude", web: "网页", other: "其他助手" },
    card: { acceptLabel: "剩余接单时间", items: "{count} 件", promised: "{time} 前做好", age: "已等待 {elapsed}", acceptBy: "请在 {elapsed} 内接单" },
    actions: { accept: "接单", acceptWithChanges: "修改后接单", reject: "拒单", markReady: "已做好", handOff: "已交付", startPrep: "开始制作" },
    empty: { new: "暂无新订单。新订单会伴随提示音出现在这里。", preparing: "暂无制作中的订单。", ready: "暂无待取餐订单。", outForDelivery: "暂无配送中的订单。" },
  },
  today: {
    title: "今日",
    notLive: { setupTitle: "您的门店还没有上线", setupBody: "完成设置后提交审核。上线前，顾客和 AI 助手都看不到您的门店。", reviewTitle: "门店审核中", reviewBody: "我们正在核对门店信息。在此期间您仍可编辑菜单和营业时间。", continue: "继续设置" },
    store: { hours: "今日营业时间", closedToday: "今日休息", special: "特殊营业时间", soldOut: "当前售罄", soldOutNone: "全部有货",
      soldOutCount: "{count} 个菜品", draft: "菜单修改", draftNone: "菜单已是最新", draftCount: "{count} 处未发布", manage: "管理" },
    service: { title: "当前出餐", waiting: "等待接单", preparing: "制作中", ready: "待取餐", outForDelivery: "配送中", missed: "今日错过" },
    figures: "今日数据", loadFailed: "无法加载今日数据。恢复连接后会自动显示。",
    needsYou: { more: "看板上还有 {count} 个", title: "需要您处理", none: "暂无待处理订单。新订单会伴随提示音出现在这里和订单看板上。", openBoard: "打开订单看板", waiting: "{count} 个订单等待接单" },
    kpi: { orders: "订单", quiet: "今天还没有订单。有订单后，这里会按小时显示。", sales: "菜品销售额", acceptTime: "平均接单用时", acceptance: "接单率", refunds: "退款", net: "到账金额", vsLastWeek: "对比上{day}", refundsLine: "退款 {amount} · 对比上{day} {delta}", netHint: "未扣除刷卡手续费" },
    rating: { title: "顾客评价", hint: "过去一年已完成订单的评分", of: "分（满分 5 分），共 {count} 个评分" },
    charts: {
      perHour: "每小时订单", perHourHint: "今天，门店时间", ordersUnit: "单", lastWeek: "上{day}：{count}",
      channels: "订单来源", channelsHint: "今日订单占比",
      acceptTimes: "每单接单用时", acceptTimesHint: "目标 2 分钟内", target: "目标 {value}",
      topItems: "热销菜品", topItemsHint: "按今日数量", missed: "错过和拒绝的订单",
      missedNone: "今天没有错过的订单。", reason: { MISSED: "已错过", REJECTED: "已拒单" },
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
