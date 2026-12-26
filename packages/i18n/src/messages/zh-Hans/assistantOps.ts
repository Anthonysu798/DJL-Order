// 运营助手的定时部分（specs/09 §9），zh-Hans。
export const assistantOps = {
  suggestion: {
    title: "助手的建议", note: "由模型根据我们自己的记录写成，不含顾客信息。处理前请对照该事项核实。",
    written: "写于 {time}", stale: "写下这条建议之后，该事项已有变化。",
    apply: "采用", applyHint: "打开这一步，由您填写原因。在您确认之前不会发送任何内容。", applied: "这一步已经执行。",
    dismiss: "忽略", dismissed: "已忽略建议",
  },
  budget: {
    failed: "本月用量未能加载。请刷新页面重试。",
    title: "本月用量", used: "已用 {used} / {budget} 个令牌", share: "已用 {percent}%",
    state: { OK: "在额度之内", WARNED: "已超过 80%", STOPPED: "额度已用完" },
    warned: "达到 80% 时，已给每位管理员发过一次邮件。",
    stopped: "本月结束前不再写新的建议。本页的提问仍然可用。如需更多额度，请为 API 和 worker 调高 {name}。",
    written: "{quantity, plural, other {已写 # 条建议}}", dismissed: "{quantity, plural, other {# 条被忽略}}",
    hint: "本页的提问和异常上的建议合并计算。月份按 UTC 计算。",
  },
  suggests: {
    title: "异常上的建议",
    body: "它每 5 分钟读取未解决的异常，并为处理人写一条建议。它可以读取该事项、不含顾客信息的订单、餐厅的状态，以及我们自己记录的各服务商数据。",
    cannot: "它没有任何可以写入的工具：不能退款、取消、派送、给任何人发消息或更改开关。每个按钮都由人来按。",
    record: "每条建议都保存在运行日志中，包括令牌数以及是否被忽略。",
  },
  mail: {
    admin_assistant_budget: {
      subject: "DJL Order：助手已用掉本月令牌的 {scope}%",
      body: "运营助手已用掉 {key} 可用令牌的 {scope}%。助手页面上的提问和异常上的建议合并计算。\n\n达到 100% 后，它在本月结束前不再写建议。提问仍然可用。\n\n如需更多额度，请为 API 和 worker 调高 OPS_ASSISTANT_MONTHLY_TOKENS。控制台的助手页面会显示用量。",
    },
  },
} as const;
