// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: ordering in a chat assistant. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { chatOrder as source } from "../en-CA/chatOrder.ts";

export const chatOrder = {
  title: "在聊天中點餐",
  metaTitle: "在對話裡點餐",
  metaDescription: "讓 ChatGPT 或 Claude 幫您向在地餐廳點餐。餐廳原價，每筆訂單固定服務費 $1，付款一律在我們的頁面完成。",
  examples: "大家會這樣問", pause: "暫停範例", play: "播放範例", example: "範例",
  asks: {
    four: "兩個人的餃子，M5V 附近自取", five: "四個人的披薩，$60 以內，外送到 M5V", six: "唐人街附近現在有什麼可以自取？",
    seven: "King West 附近自取一份素食午餐", eight: "M5V 附近的珍珠奶茶，半糖",
  },
  how: {
    title: "怎麼用",
    ask: { title: "說出想吃什麼、在哪裡", body: "給郵遞區號或街區就夠了。" },
    cart: { title: "助理準備購物車", body: "它會搜尋營業中的餐廳，並顯示全價。" },
    pay: { title: "在我們的頁面付款", body: "您會收到一個連結，填寫資料並付款。" },
  },
} as const satisfies CatalogShape<typeof source>;
