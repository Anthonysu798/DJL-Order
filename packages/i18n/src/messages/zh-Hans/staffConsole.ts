// 员工后台的框架及随之新增的页面（specs/09 §1）。
export const staffConsole = {
  product: "运营", search: "搜索", build: "版本 {version}",
  menu: { open: "打开菜单", close: "关闭菜单", title: "菜单" },
  group: { operate: "运营", network: "网络", money: "资金", control: "控制", records: "记录", account: "账户" },
  nav: { overview: "总览", referrals: "推荐与积分", system: "系统" },
  account: { open: "账户" },
  notices: {
    title: "通知", unreadCount: "{quantity, plural, other {通知，# 条未读}}", all: "全部", unread: "未读", markAll: "全部标为已读",
    empty: "没有待处理事项", emptyUnread: "已全部读完", emptyBody: "未解决的问题、待回复的工单和待审核的餐厅会显示在这里。",
    end: "没有更多了", urgent: "紧急", review: "可以审核", reply: "待回复",
  },
  signOut: { failed: "您仍处于登录状态", failedBody: "退出请求未到达服务器。请检查网络后重试。如果要离开座位，请关闭此浏览器。" },
  problem: { body: "此页面无法加载，没有任何更改。请重试；如果一直出现，请告知值班工程师。", code: "代码 {code}" },
  missing: { title: "此地址没有内容", body: "链接可能已过期，或者它指向的内容您无权打开。没有任何更改。", home: "返回总览" },
  verify: { aside: "网络上的每一笔订单、每一家餐厅和每一笔打款都经由此后台，所以需要验证两次。" },
  newBuild: { title: "新版本已就绪。", body: "重新加载即可使用。此页面上已输入但未保存的文字将丢失。", reload: "重新加载" },
  system: {
    lead: "此 API 进程、所在机器和数据库。更新于 {time}", scope: "这些数字来自作出应答的 API 实例。每个实例各自统计，重启后从零开始。",
    figures: {
      cpu: "处理器（此进程）", load: "{quantity, plural, other {负载 {load}，共 # 核}}", memory: "已用内存", heap: "堆已用 {share}",
      requests: "最近一分钟请求数", errors: "{quantity, plural, other {最近一小时 # 个服务器错误}}", noErrors: "最近一小时没有服务器错误",
      loop: "事件循环延迟", ms: "{quantity} 毫秒", loopSlow: "应答正在变慢", loopFine: "最近一分钟 99% 的定时器",
    },
    traffic: { title: "每分钟请求数", hint: "最近一小时，此实例。不含健康检查。", unit: "个请求", total: "请求", errors: "服务器错误", slow: "耗时一秒以上" },
    capacity: { title: "剩余空间", hint: "超过九成时变为红色。", heap: "此进程的堆", machine: "机器内存", disk: "磁盘", connections: "数据库连接" },
    running: { title: "运行中的版本", version: "提交", started: "启动时间", uptime: "已运行", runtime: "运行环境", database: "数据库大小", outbox: "待发送的任务", outboxOldest: "{quantity}，最早 {age}" },
  },
  overview: {
    when: "{day} · 更新于 {time}", openLive: "打开实时看板",
    needs: {
      title: "需要人工处理", none: "没有待处理事项", noneBody: "超时的问题、未回复的工单和待审核的餐厅会显示在这里。", open: "打开",
      overdue: "{quantity, plural, other {# 个问题已超时}}", overdueBody: "在异常页面中最早的排在最前。",
      unwatched: "{quantity, plural, other {# 家餐厅有订单但无人看屏幕}}", unwatchedBody: "请在订单超时前致电他们。",
      reply: "{quantity, plural, other {# 个工单待回复}}", replyUrgent: "{quantity} 个标为紧急", replyBody: "顾客最后发言，或尚无人回复。",
      review: "{quantity, plural, other {# 家餐厅可以审核}}", reviewBody: "每家需两人批准后才能上线。",
      off: "{quantity, plural, other {# 个开关已关闭}}", offBody: "已关闭的功能顾客无法使用。",
    },
    figures: {
      under: "进行中的订单", waiting: "等待餐厅接单", deliveries: "配送中", problems: "未解决的问题",
      late: "{quantity} 个延误", stores: "{quantity, plural, other {来自 # 家餐厅}}", waitingNote: "尚未接单", noCourier: "{quantity} 个没有骑手", onTime: "没有延误", inTime: "没有超时",
    },
    stages: { title: "各阶段订单", hint: "所有尚未完成的订单。", none: "没有进行中的订单。" },
    network: { title: "网络", live: "已上线餐厅", review: "等待审核", busy: "当前有订单的餐厅", watching: "正在看订单屏幕", of: "{part} / {whole}" },
  },
} as const;
