// zh-Hans: customer site, new look: account settings: language. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { lang as source } from "../en-CA/lang.ts";

export const lang = {
  title: "语言",
  lead: "本网站以及订单相关消息所用的语言。",
  draft: "翻译草稿",
  name: { enCA: "英语（加拿大）", frCA: "法语（加拿大）", zhHans: "中文（简体）", zhHant: "中文（繁体）" },
  currency: "无论选择哪种语言，价格始终以加元显示。",
  failed: "语言没有更改。请检查网络连接后重试。",
  preview: { title: "预览", label: "DJL Order 预览：{language}" },
} as const satisfies CatalogShape<typeof source>;
