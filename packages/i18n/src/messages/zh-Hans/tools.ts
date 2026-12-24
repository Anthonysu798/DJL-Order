// Staff tools (specs/09), zh-Hans.
export const tools = {
  nav: { live: "实时", support: "客服", fees: "费用", audit: "审计日志", privacy: "隐私" },
  errors: {
    NOTICE_REQUIRED: "请先通知餐厅。生效前须提前 14 天通知。", NOTICE_TOO_LATE: "距生效不足 14 天。请拒绝并提议更晚的日期。", NO_NOTICE_NEEDED: "没有人多付钱，无需通知。", ALREADY_NOTIFIED: "已通知过餐厅。",
    COSIGN_REQUIRED: "这是您提议的，需由另一个人批准。", FEE_PENDING: "这里已有一项改动等待决定。", FEE_SCHEDULED: "该时段已安排了其他改动。", FEE_OVER: "这项改动已过期。", DECIDED: "这项改动已有决定。", notFound: "没有找到，请核对后重试。",
  },
  live: {
    title: "实时", updated: "更新于 {time}", stale: "无法刷新，以下是 {time} 的数据。", now: "当前订单", stage: { PLACED: "等待接单", ACCEPTED: "已接单", PREPARING: "制作中", READY: "已做好", OUT_FOR_DELIVERY: "配送中" },
    deliveries: "配送", underWay: "进行中", noCourier: "找不到骑手", late: "延误", problems: "未处理的问题", noProblems: "没有未处理的问题。", overdue: "{quantity} 项超时", off: "已关闭", allOn: "全部开启。",
    stores: "有订单的门店", storesHint: "可能需要致电的门店排在最前。接单时间和漏单统计最近两小时。", noStores: "最近两小时没有门店接到订单。",
    store: "门店", inFlight: "进行中", waiting: "等待接单", accept: "接单时间", missed: "漏单", screen: "接单屏幕", screenOn: "已打开", screenOff: "无人查看",
    channels: "今日各渠道", channelsHint: "从购物车到订单，自多伦多时间零点起。", channel: "渠道", carts: "购物车", checkouts: "付款页", orders: "订单", noChannels: "今天还没有购物车。",
  },
  support: {
    title: "客服", views: { ACTIVE: "未处理", LIVE_ORDERS: "订单进行中", WAITING_MERCHANT: "等待餐厅", WAITING_CUSTOMER: "等待顾客", DONE: "已关闭" }, kind: "类型", allKinds: "全部类型",
    category: { MISSING_ITEM: "少了东西", WRONG_ITEM: "送错餐品", QUALITY: "餐品质量", LATE: "延误", NOT_DELIVERED: "未送达", PAYMENT: "付款", ACCOUNT: "账户", ALLERGY: "过敏反应", SAFETY: "司机安全", OTHER: "其他" },
    status: { OPEN: "未处理", WAITING_CUSTOMER: "等待顾客", WAITING_MERCHANT: "等待餐厅", RESOLVED: "已关闭", CLOSED: "已关闭" },
    urgent: "紧急", needsReply: "需要回复", empty: "这里没有个案", emptyBody: "顾客和司机反馈的问题会显示在这里。", opened: "创建于 {time}", noStore: "无门店", back: "全部个案", reported: "对方的描述", photo: "顾客的照片 {number}", noWords: "没有留言。", conversation: "对话",
    thread: { CUSTOMER: "顾客", RESTAURANT: "餐厅", INTERNAL: "内部备注" },
    threadHint: { CUSTOMER: "会通过邮件发给顾客，并显示在其订单页。", RESTAURANT: "会通过邮件发给店主，并显示在订单看板。", INTERNAL: "只有 DJL Order 员工能看到。" },
    write: { CUSTOMER: "给顾客的留言", RESTAURANT: "给餐厅的留言", INTERNAL: "备注" }, send: { CUSTOMER: "发送给顾客", RESTAURANT: "发送给餐厅", INTERNAL: "保存备注" },
    noMessages: "暂无内容。", you: "您", staff: "DJL Order 员工", customer: "顾客", noCustomerThread: "这是司机对该顾客的反馈，不能让顾客知道，因此无法在这里给顾客留言。", closedThread: "个案已关闭，重新打开后才能留言。", noOrderThread: "这个个案与订单无关，没有可联系的对象。",
    name: "名字", email: "邮箱", phone: "电话", orders: "订单数", refunds: "90 天内退款", unknown: "未提供", masked: "完整联系方式在订单页查看。",
    take: "由我处理", close: "关闭个案", reopen: "重新打开", closeTitle: "关闭这个个案？", closeEffect: "异常列表中对应的事项也会关闭。如果顾客再次留言，两者都会重新打开。", reopenTitle: "重新打开这个个案？", reopenEffect: "它会回到未处理列表和异常列表。",
  },
  fees: {
    title: "费用", lead: "DJL Order 每单收取的服务费。无论订单来自哪个应用，费用都一样。", current: "当前及已安排", everywhere: "默认", everywhereHint: "新门店从默认费用开始。已签协议的门店保留自己的条款，需单独更改。", same: "{count, plural, other {# 家门店与默认相同}}", payer: { CUSTOMER: "顾客支付", MERCHANT: "餐厅支付", NONE: "免服务费" }, from: "从 {from} 起", between: "{from} 至 {to}", noCurrent: "尚未设置费用。",
    propose: "提议改动", pending: "等待决定", nonePending: "没有待决定的改动。", decided: "已决定", status: { APPROVED: "已批准", REJECTED: "已拒绝" },
    notice: "{count, plural, other {须在生效前 14 天通知 # 家门店。}}", told: "已于 {time} 通知餐厅。", noNotice: "没有人多付钱，无需通知。", mine: "这是您提议的，需由另一个人批准。", notify: "通知餐厅", approve: "批准", reject: "拒绝", takeBack: "撤回",
    confirm: { notify: "通知餐厅？", approve: "批准这项费用？", reject: "放弃这项改动？" },
    effect: { notify: "每位店主会收到邮件，并在后台看到新费用。", approve: "从生效日起，新报价使用此费用。已向顾客显示的价格仍用旧费用。", reject: "一切照旧。如果已通知餐厅，他们会收到取消邮件。" },
    formTitle: "提议费用改动", formEffect: "需由您以外的管理员批准后才会生效。", where: "范围", oneStore: "单个门店", who: "由谁支付", amount: "每单费用（加元）", amountHint: "最高 5.00。", amountWrong: "请输入 0.01 至 5.00 之间的金额。",
    starts: "首日", startsHint: "如果有人要多付钱，请选择至少 15 天后的日期。", startsWrong: "请选择今天或以后的日期。", ends: "最后一天（可选）", endsHint: "之后费用恢复原样。", endsWrong: "最后一天不能早于首日。", submit: "提交批准",
  },
  audit: {
    title: "审计日志", lead: "员工做过的所有改动，最新的在前。查看此页不会改变任何内容；下载会被记录。", action: "操作开头", actionHint: "例如 store 或 fee.approve", target: "对象开头", targetHint: "ID，或 order 等类型", actor: "人员开头", actorHint: "对方的邮箱",
    find: "搜索", export: "下载 CSV", empty: "没有匹配的记录", emptyBody: "请尝试更短的词。", older: "更早", newest: "回到最新", system: "DJL Order", show: "改动内容", before: "改动前", after: "改动后", request: "请求 {id}", nothing: "没有记录。",
  },
  privacy: {
    title: "隐私", lead: "任何人都可以索取自己的数据副本或申请删除账户，均须在 30 天内完成。", kind: { ACCESS: "数据副本", PORTABILITY: "数据转移", CORRECTION: "更正", DELETION: "删除账户" },
    status: { RECEIVED: "已收到", VERIFIED: "已核实", IN_PROGRESS: "处理中", COMPLETED: "已完成", REJECTED: "已拒绝" }, due: "截止 {date}", overdue: "已逾期，截止日为 {date}", finished: "完成于 {date}", erased: "资料已删除",
    waiting: { HAS_ROLE: "等待中：此人仍在餐厅或 DJL Order 任职。", ACTIVE_ORDER: "等待中：仍有订单进行中。", RECENT_ORDER: "等待中：最后一笔订单结束不足一周。", UNSETTLED: "等待中：仍有退款或问题反馈未处理。" }, automatic: "DJL Order 很快会自动删除此账户。",
    empty: "没有申请", emptyBody: "通过邮件收到的申请也请添加到这里。", add: "添加申请", addTitle: "有人索取自己的数据", addEffect: "请先确认邮件来自该账户的邮箱地址。", email: "账户邮箱", emailWrong: "请输入完整的邮箱地址。", addConfirm: "添加申请",
    show: "获取其数据", showTitle: "获取此人的数据？", showEffect: "您将看到 DJL Order 保存的关于此人的全部资料。此操作会被记录。", complete: "标记为已发送", completeTitle: "副本已发送了吗？", completeEffect: "会关闭此申请。请先把文件发到该账户的邮箱。", reject: "拒绝", rejectTitle: "拒绝此申请？", rejectEffect: "请写明原因。对方可以向隐私专员投诉。",
    copyTitle: "此申请的数据", once: "只显示一次，离开页面前请保存。", download: "下载文件", print: "打印或存为 PDF", hide: "隐藏",
  },
  store: {
    joined: { title: "加入方式", hint: "两家同样好的餐厅，直接加入的排在前面。任何餐厅都不能花钱改变这一点。", DIRECT: "直接加入", PARTNER: "通过合作伙伴加入", change: "更改", confirm: "更改 {store} 的加入方式？", effect: { DIRECT: "与其他餐厅同样好时，它会排在前面。", PARTNER: "它会排在同样好的直接加入的餐厅之后。" } },
    cause: "原因类别", causes: { FOOD_SAFETY: "食品安全", OTHER: "其他" }, foodSafety: "店主会收到紧急邮件，没人接的订单会取消且不收费。随后请查看最近 7 天的每个订单：名单会显示在此页。解除停业需要两个人。",
  },
} as const;
