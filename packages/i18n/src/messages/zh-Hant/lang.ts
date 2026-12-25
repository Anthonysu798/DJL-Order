// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: language. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { lang as source } from "../en-CA/lang.ts";

export const lang = {
  title: "語言",
  lead: "本網站以及訂單相關訊息所用的語言。",
  draft: "翻譯草稿",
  name: { enCA: "英文（加拿大）", frCA: "法文（加拿大）", zhHans: "中文（簡體）", zhHant: "中文（繁體）" },
  currency: "無論選用哪種語言，價格一律以加幣顯示。",
  failed: "語言沒有更改。請檢查網路連線後再試一次。",
  preview: { title: "預覽", label: "DJL Order 預覽：{language}" },
} as const satisfies CatalogShape<typeof source>;
