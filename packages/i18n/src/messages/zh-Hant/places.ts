// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: addresses. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { places as source } from "../en-CA/places.ts";

export const places = {
  title: "地址",
  lead: "為外送儲存的地址。此列表只顯示城市和郵遞區號前半部分。修改地址或結帳時可以看到完整地址。",
  add: "新增地址",
  close: "關上地址表格",
  back: "返回地址列表",
  loading: "正在載入您的地址",
  other: "其他",
  empty: { title: "沒有已儲存的地址", body: "新增一個地址，下次點外送時就可以直接選用。" },
  label: {
    legend: "標籤", home: "住家", work: "公司", other: "其他",
    name: "名稱（可不填）", nameHint: "例如「度假屋」或「父母家」。您的 AI 助理可以使用這個名稱。",
  },
  form: {
    street: "街道地址", streetExample: "120 King St W",
    unit: "室別（可不填）", unitExample: "1804",
    city: "城市", cityExample: "Toronto",
    province: "省或地區",
    postal: "郵遞區號", postalExample: "M5V 2T6",
    notes: "外送備註", optional: "（可不填）", notesExample: "門禁密碼、入口、放在哪裡",
  },
  makeDefault: { label: "設為我的預設地址", hint: "結帳時優先選用。" },
  saving: "正在儲存",
  saved: "地址已儲存",
  updated: "地址已更新",
  savedNotDefault: "地址已儲存，但未能設為預設。請在列表中再試一次。",
  offline: "您已離線。請重新連線後再試。沒有任何更動。",
  remove: {
    title: "移除這個地址？",
    body: "結帳時和您的 AI 助理將不再提供「{address}」。已下的訂購不受影響。",
    keep: "保留",
  },
  province: {
    AB: "亞伯達省", BC: "卑詩省", MB: "曼尼托巴省", NB: "新不倫瑞克省", NL: "紐芬蘭與拉布拉多省", NS: "新斯科細亞省", NT: "西北地區",
    NU: "努納武特地區", ON: "安大略省", PE: "愛德華王子島省", QC: "魁北克省", SK: "薩斯喀徹溫省", YT: "育空地區",
  },
} satisfies CatalogShape<typeof source>;
