// zh-Hans: customer site, new look: account settings: addresses. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { places as source } from "../en-CA/places.ts";

export const places = {
  title: "地址",
  lead: "为配送保存的地址。此列表只显示城市和邮编前半部分。修改地址或结账时可以看到完整地址。",
  add: "添加地址",
  close: "关闭地址表单",
  back: "返回地址列表",
  loading: "正在加载您的地址",
  other: "其他",
  empty: { title: "没有已保存的地址", body: "添加一个地址，下次点外卖配送时就可以直接选用。" },
  label: {
    legend: "标签", home: "家", work: "公司", other: "其他",
    name: "名称（可选）", nameHint: "例如“度假屋”或“父母家”。您的 AI 助手可以使用这个名称。",
  },
  form: {
    street: "街道地址", streetExample: "120 King St W",
    unit: "单元号（可选）", unitExample: "1804",
    city: "城市", cityExample: "Toronto",
    province: "省或地区",
    postal: "邮政编码", postalExample: "M5V 2T6",
    notes: "配送备注", optional: "（可选）", notesExample: "门禁密码、入口、放在哪里",
  },
  makeDefault: { label: "设为我的默认地址", hint: "结账时优先选用。" },
  saving: "正在保存",
  saved: "地址已保存",
  updated: "地址已更新",
  savedNotDefault: "地址已保存，但未能设为默认。请在列表中重试。",
  offline: "您已离线。请重新连接后再试。没有任何更改。",
  remove: {
    title: "删除这个地址？",
    body: "结账时和您的 AI 助手将不再提供“{address}”。已下的订单不受影响。",
    keep: "保留",
  },
  province: {
    AB: "艾伯塔省", BC: "不列颠哥伦比亚省", MB: "曼尼托巴省", NB: "新不伦瑞克省", NL: "纽芬兰与拉布拉多省", NS: "新斯科舍省", NT: "西北地区",
    NU: "努纳武特地区", ON: "安大略省", PE: "爱德华王子岛省", QC: "魁北克省", SK: "萨斯喀彻温省", YT: "育空地区",
  },
} satisfies CatalogShape<typeof source>;
