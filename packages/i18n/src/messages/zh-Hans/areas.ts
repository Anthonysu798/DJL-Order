// 开放与关闭地区（specs/09 §3.4）。
export const areas = {
  provinces: "省和地区", didOpen: "地区已开放", didClose: "地区已关闭", didSave: "地区已保存", didTick: "已勾选", didUntick: "已撤回勾选",
  figures: { open: "已开放的省", listed: "{quantity, plural, other {其中 # 个仅开放所选城市}}", closed: "已关闭的省", stores: "已开放省份内的餐厅" },
  title: "地区", lead: "只有开放的地区可以下单。关闭后，当地餐厅会隐藏，也不能新建购物车或付款。已下的订单、退款和客服照常进行。",
  closeOnly: "您的角色可以关闭地区，开放需要管理员操作。", open: "开放", closed: "关闭", listed: "仅开放所选城市",
  province: {
    AB: "阿尔伯塔省", BC: "不列颠哥伦比亚省", MB: "曼尼托巴省", NB: "新不伦瑞克省", NL: "纽芬兰与拉布拉多省", NS: "新斯科舍省", NT: "西北地区", NU: "努纳武特地区", ON: "安大略省",
    PE: "爱德华王子岛省", QC: "魁北克省", SK: "萨斯喀彻温省", YT: "育空地区",
  },
  stores: "{count, plural, =0 {没有餐厅} other {# 家餐厅}}", changed: "{who} 于 {time} 更改：{reason}", nobody: "DJL Order", change: "更改", details: "{place}详情",
  checklist: "开放前须完成", checkNote: "拿到书面确认后再勾选。", done: "{who}，{time}", tick: "勾选", untick: "撤回", tickTitle: "为{place}勾选此项？", untickTitle: "为{place}撤回此项？",
  tickEffect: "系统会记录您的姓名和时间。请在下方写明书面确认存放在哪里。", untickEffect: "重新勾选之前，该地区不能再开放。", closeFirst: "请先关闭{place}，再撤回勾选。",
  check: {
    LEGAL: "律师已确认", TAX: "会计师已确认税务", CITY_LICENCE: "已核对市政执照", FOOD_ROLE: "已明确我们在当地的食品销售方身份",
    QC_BILLING: "经认证的餐厅开票已通过 POS 正常运行", QC_FRENCH: "所有内容均有法语", QC_PRIVACY: "隐私影响评估已完成",
  },
  taxUnconfirmed: "省税尚未确认。目前当地餐食只收 GST。",
  cities: "城市", noCities: "当地还没有餐厅，也没有单独设置的城市。", follows: "跟随全省设置", waits: "全省开放后随之开放", addCity: "设置其他城市", city: "城市",
  cityTitle: "设置{place}的城市", newState: "更改为",
  choice: { OPEN_ALL: "开放，包括所有城市", OPEN_LISTED: "开放，仅限我选择的城市", CLOSED: "关闭", OPEN_ALL_NOTE: "仍可单独关闭某个城市。", OPEN_LISTED_NOTE: "每个城市都保持关闭，直到您按名称开放。" },
  cityChoice: { OPEN: "开放", CLOSED: "关闭" },
  partOf: "这里属于 {city}。更改会用于整个 {city}。", missing: "请先勾选：{list}",
  impact: "这会改变 {stores} 家餐厅对顾客的显示，涉及 {carts} 个未结账的购物车。", impactNone: "没有餐厅会因此显示或隐藏。", impactLoading: "正在统计餐厅…", impactFailed: "无法统计受影响的餐厅，暂时不能更改。", cityShort: "请输入城市名称，至少 2 个字。",
  confirmOpen: "立即开放", confirmClose: "立即关闭", save: "保存",
  signUp: { closed: "DJL Order 尚未在{city}开放。您可以先完成设置，我们会保留，但要等当地开放后餐厅才能上线。", waitlist: "开放时发邮件通知我" },
} as const;
