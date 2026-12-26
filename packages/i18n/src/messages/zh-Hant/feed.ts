// zh-Hant — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the home feed. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { feed as source } from "../en-CA/feed.ts";

export const feed = {
  title: "首頁",
  cats: { label: "餐點種類", back: "向左捲動餐點種類", forward: "向右捲動餐點種類" },
  cat: {
    pizza: "披薩", burgers: "漢堡", sushi: "壽司", bubbleTea: "珍珠奶茶", pho: "越南河粉", dumplings: "餃子", ramen: "拉麵", chicken: "炸雞", tacos: "塔可",
    curry: "咖哩", salads: "沙拉", noodles: "麵食", fries: "薯條", sandwiches: "三明治", bbq: "燒烤", dessert: "甜點", coffee: "咖啡", breakfast: "早餐",
  },
  chips: { label: "篩選", price: "$ 和 $$", clear: "全部清除" },
  ask: { picked: "您選了{food}。請告訴我們在哪裡找。" },
  again: { title: "再點一次", action: "重新點餐" },
  row: { previous: "上一組", next: "下一組" },
  quick: { title: "{minutes} 分鐘內可自取" },
  cuisines: { title: "依料理瀏覽" },
  band: {
    title: "想直接問？", lead: "DJL Order 可以在 ChatGPT 和 Claude 裡使用。講出想吃什麼、在哪裡，然後在結帳頁面付款。",
    chatgpt: "ChatGPT", claude: "Claude", examples: "大家會這樣問", pause: "暫停範例", play: "繼續播放範例",
  },
  asks: {
    one: "兩碗越南河粉，6 點自取", two: "四個人吃的披薩，$60 以內，外送", three: "M5V 附近現在有哪家餃子店營業？", four: "把我上次的珍珠奶茶再點一次",
    five: "15 分鐘內能自取的素食午餐", six: "在我的購物車裡加一杯可樂", seven: "今晚能送到 M5V 的清真餐廳", eight: "和兩位朋友發起炸雞團購",
  },
  list: { all: "全部餐廳", near: "{place} 附近的{what}", nearYou: "您附近的{what}", matching: "符合條件的餐廳" },
  empty: { body: "換一種餐點，或清除篩選，查看您附近的所有餐廳。", reset: "顯示全部餐廳" },
} as const satisfies CatalogShape<typeof source>;
