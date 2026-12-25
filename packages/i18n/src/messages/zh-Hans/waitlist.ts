// 候补名单（EC-003、CASL），zh-Hans。
export const waitlist = {
  submit: "开通时发邮件给我", city: "城市", email: "邮箱", doneTitle: "已加入名单", lookElsewhere: "看看其他地方",
  customer: {
    title: "让 DJL Order 来您的城市", lead: "告诉我们您在哪里。想要的人越多，我们来得越快。", done: "DJL Order 在{place}开通时，我们会给您发一封邮件。",
    promise: "DJL Order 在您的城市开通时会给您发一封邮件，之后就删除您的邮箱地址。没有其他营销邮件。",
  },
  restaurant: {
    title: "餐厅注册已暂停", lead: "我们暂时不接受新餐厅。留下邮箱，重新开放时我们会通知您。", done: "{place}的餐厅可以注册时，我们会给您发一封邮件。",
    promise: "您所在城市的餐厅可以注册时，DJL Order 会给您发一封邮件，之后就删除您的邮箱地址。没有其他营销邮件。",
  },
  leave: {
    link: "改变主意了？把邮箱移出名单", title: "退出候补名单", lead: "请输入您留下的邮箱。我们会把它从所有候补名单中删除，不再发送邮件。",
    submit: "移出名单", doneTitle: "您已不在名单上", done: "如果这个邮箱在名单上，我们已将其删除，您不会收到那封邮件。您可以随时重新加入。",
    busy: "现在操作的人很多，请稍后再试。",
  },
  problem: { email: "请输入类似 name@example.ca 的邮箱。", city: "请只输入城市名称。", province: "请选择省份。", busy: "正在注册的人很多，请一分钟后再试。", failed: "操作未成功，请重试。" },
} as const;

/** Staff console only: customers never download it. */
export const waitlistConsole = {
  search: "搜索地点", done: "邮件正在发出", gone: "那里已经没有人在等了。请刷新页面查看最新名单。",
  figures: { customers: "等待中的顾客", restaurants: "等待中的餐厅", places: "有人等待的地点", ready: "现在可以通知的地点" },
  title: "候补名单", CUSTOMER: "顾客", RESTAURANT: "餐厅", waiting: "{quantity} 人在等", since: "自 {date}", live: "{quantity, plural, other {# 家餐厅营业中}}",
  noStores: "那里还没有营业的餐厅", signUpOff: "那里的餐厅注册已关闭", tell: "通知他们已开通", confirmTitle: "通知{place}的人？",
  effect: "现在会给 {quantity} 人各发一封邮件，随后删除他们的邮箱并移出名单。此操作无法撤销。",
  empty: "没有人在等", emptyBody: "在 DJL Order 尚未开通的地方找餐厅的人，可以留下邮箱。",
} as const;
