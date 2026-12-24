// Food-safety stops and permits (specs/09 §2, 05 §5, EC-243–245): the restaurant's red button and its papers, and our staff's side.
export const safety = {
  stop: {
    button: "食品安全停业", title: "因食品安全停止所有订单？",
    body: "新订单会立即停止。您还没接的订单会取消，不会向任何人收费。只有 DJL Order 能重新开启您的餐厅，我们会打电话给您。",
    since: "从什么时候起食物可能有问题？", range: { HOUR: "最近 1 小时", DAY: "最近 24 小时", WEEK: "最近 7 天" },
    note: "发生了什么", noteHint: "至少 10 个字。只有 DJL Order 员工能看到。", confirm: "停止所有订单", failed: "餐厅没有停下来，请重试。还是不行？请先暂停餐厅，并致电 DJL Order 客服。", reachUs: "联系我们", holdBack: "请不要交出这个订单。这里的订单已停止。",
    stopped: "{store} 自 {time} 起因食品安全停业。请不要再出售有问题的食物。DJL Order 会致电给您并重新开启餐厅。",
  },
  /** On every dashboard page while the store looks open but gets no orders (EC-242, EC-245). */
  off: { title: "{store} 目前收不到订单。", FOOD_PERMIT: "我们没有这家餐厅的有效食品执照。", AREA_CLOSED: "DJL Order 目前在您的地区暂停服务。", send: "提交执照" },
  permit: {
    title: "执照和保险", body: "DJL Order 核对后您才能开始销售。到期前 30 天、7 天和最后一天，我们会发邮件提醒您。",
    kind: { FOOD_PREMISES: "食品执照", DRIVER_INSURANCE: "自有司机的保险" },
    why: { FOOD_PREMISES: "没有有效执照，就不会有新订单。", DRIVER_INSURANCE: "没有保险，就不提供自有司机配送。自取照常。" },
    until: "有效期至 {date}", ended: "已于 {date} 到期", missing: "还没有提交", waiting: "正在核对", newer: "正在核对新的一份", refused: "我们无法接受：{note}",
    send: "提交", renew: "提交新的", ownerOnly: "只有店主可以提交。", loadFailed: "无法加载您的证件。",
    formTitle: { FOOD_PREMISES: "您的食品执照", DRIVER_INSURANCE: "您司机的保险" },
    number: "证件上的号码", issuer: "签发机构", issuerHint: "例如多伦多市政府，或您的保险公司。", expires: "最后有效日", submit: "提交核对", sent: "已提交。我们会核对，有问题会发邮件给您。",
    errors: { past: "这份证件已经到期。", waiting: "您上次提交的还在核对中。", unsafe: "请只用普通文字和数字，不要放链接。", invalid: "请检查号码、签发机构和日期。" },
  },
  staff: {
    title: "食品安全停业", body: "所有停业都关闭后，餐厅才能恢复销售。每一次都要给每个订单记录结果，并由两个人确认。", another: "再开始一次停业",
    startTitle: "开始食品安全停业？", startEffect: "新订单停止，没人接的订单取消且不收费，店主会收到紧急邮件。",
    by: { RESTAURANT: "由餐厅发起", STAFF: "由 DJL Order 发起" }, since: "{time} 之后的订单", progress: "已查看 {reviewed} / {affected} 个订单",
    orders: "可能受影响的订单", ordersHint: "请致电这些顾客。打开订单可以看到联系方式。", none: "这段时间没有订单。", more: "显示更多", loadFailed: "订单没有加载出来。",
    reported: "反映过问题", outcome: "{code} 的结果", outcomes: { NONE: "还没查看", CONTACTED: "已联系到顾客", NO_ANSWER: "没人接听", NOT_AFFECTED: "不受影响" },
    clear: "已恢复安全", clearTitle: "可以安全地恢复销售了吗？", clearEffect: "请写下判断依据。之后要由另一个人关闭这次停业。",
    cleared: "{time} 确认安全：{note}", needSecond: "您已确认安全。要由另一个人来关闭。", close: "关闭停业", closeTitle: "关闭这次停业？", closeEffect: "如果这是最后一次停业，而且所有检查都通过，餐厅会立即上线。",
    waiting: "被扣下、等待决定的订单", waitingHint: "请取消订单并退款；如果食物是安全的，请在异常列表里关闭它的条目并写明原因：停业解除后订单会继续。", toItems: "前往异常列表",
    blocked: "停业已结束，但餐厅仍未恢复。店主已收到邮件。还缺：", canReinstate: "没有未关闭的停业，所有检查都已通过。您可以恢复这家餐厅。",
    stillStopped: "没有未关闭的停业。请先补齐缺少的内容，再恢复餐厅。",
  },
  review: {
    title: "执照和保险", none: "还没有提交。", issuer: "由 {issuer} 签发", verify: "核对无误", reject: "拒绝", verifyTitle: "这份证件有效吗？", rejectTitle: "拒绝这份证件？",
    verifyEffect: "请先向签发机构核对号码。确认后立即生效，并取代旧的一份。", rejectEffect: "店主会通过邮件收到您的说明，并可以重新提交。",
  },
} as const;
