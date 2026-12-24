// 多人拼单（03 CART-015）。
import type { CatalogShape } from "../../translate/index.ts";
import type { group as source } from "../en-CA/group.ts";

export const group = {
  host: {
    title: "一起点餐", lead: "分享一个链接，朋友把自己的菜加进这个购物车，由您统一付款。", start: "一起点餐",
    formTitle: "一起点餐", formLead: "朋友打开链接，输入名字就能选菜，不需要账号。", settingsTitle: "拼单设置",
    name: "您的名字", nameHint: "朋友会看到。", limit: "每人上限", limitHint: "税前菜品金额。留空表示不限。", limitInvalid: "请输入 $1 到 $500 之间的金额，或留空。",
    time: "选菜时间", minutes: "{count, plural, other {# 分钟}}", hours: "{count, plural, other {# 小时}}", keepTime: "保持不变",
    create: "获取链接", save: "保存", close: "关闭", link: "给朋友的链接", copy: "复制链接", copied: "链接已复制", copyFailed: "没有复制成功，请选中链接后手动复制。", share: "分享", qr: "链接二维码",
    linkGone: "链接只显示一次。如果找不到了，请新建一个。", newLink: "新建链接",
    until: "朋友可以选到 {time}", closed: "选菜已结束，您可以去结账了。", limitIs: "每人最多 {amount}", settings: "设置", stop: "结束选菜", again: "再给 30 分钟",
    people: "朋友", nobody: "还没有人加入。", choosing: "还在选", done: "选好了", dishes: "{count, plural, =0 {还没有选菜} other {# 份}}", soldOut: "有菜品售罄",
    remove: "移除", removeName: "移除{name}", removeTitle: "移除{name}？", removeBody: "对方的菜会从购物车移除。在您新建链接之前，对方仍可用原链接再次加入。", keep: "保留",
    resetTitle: "新建链接？", resetBody: "旧链接将失效。没有保留的朋友会离开，他们的菜也会移除。", resetWho: "保留谁", resetNo: "继续用旧链接",
    you: "您", dishesOf: "{name}的菜", waiting: "{count, plural, other {还有 # 位朋友在选。}}",
  },
  friend: {
    metaTitle: "多人拼单", invite: "{organizer}邀请您一起点餐", from: "来自 {store}，由{organizer}统一付款。", name: "您的名字", nameHint: "其他人会看到，也会写在您的餐袋上。", join: "加入",
    until: "请在 {time} 前选好", limit: "每人最多 {amount}（税前菜品金额）", limitLeft: "您的菜：{amount}，上限 {limit}", yours: "您的菜", yoursTotal: "您的菜（税前）", none: "您还没有选菜。", choose: "从下面的菜单里选吧。",
    everyone: "所有人", organizer: "发起人", you: "您", nothing: "还没有选", done: "选好了", choosing: "正在选", imDone: "我选好了", imDoneHint: "{organizer}会知道您已选好，您仍然可以修改。",
    menu: "菜单", added: "{name}已加入", loading: "正在打开拼单…",
    closedTitle: "选菜已结束", closedBody: "{organizer}正在完成订单，您的菜已包含在内。", payingTitle: "{organizer}正在付款", payingBody: "现在不能修改菜品，页面会自动更新。",
    orderedTitle: "已下单", orderedReady: "大约 {time} 做好", orderedWait: "正在等待餐厅接单。", notOrderedTitle: "没有下单", notOrderedBody: "这个订单没有完成，请问问{organizer}。",
    invalidTitle: "这个链接无法使用", invalidBody: "拼单可能已经结束，或者有了新链接。请联系发给您链接的人。", browse: "找餐厅", errorTitle: "没有加载出来", errorBody: "请检查网络后重试。", menuFailed: "菜单没有加载出来。", stale: "内容可能不是最新，正在重试…",
  },
  errors: {
    name: "请输入名字，不要包含链接或电话号码。", taken: "已经有人用这个名字了，请加一个字。", full: "这个拼单人数已满。", limit: "超过了每人上限。", max: "整个订单已达到餐厅的上限。", closed: "选菜刚刚结束，没有任何改动。",
    soldOut: "这道菜刚刚售罄，请另选。", paused: "这家餐厅现在不接单。", rate: "尝试次数太多，请稍等再试。", offline: "网络已断开，请恢复连接后重试。", generic: "操作没有成功，请重试。",
  },
  chat: {
    started: "把 join_url 交给用户发给朋友。朋友在该页面选菜，他们的菜会出现在 get_cart 的 for_person 下。大家选好后，继续使用 quote_order。",
    running: "这个购物车已经有拼单，链接在开始时已给出。如果找不到了，请加上 new_link: true 再次调用，旧链接随即失效。用 get_cart 查看朋友加的菜，然后使用 quote_order。",
  },
} as const satisfies CatalogShape<typeof source>;
