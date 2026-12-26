// zh-Hans: customer site, new look: the home feed. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { feed as source } from "../en-CA/feed.ts";

export const feed = {
  title: "首页",
  cats: { label: "餐点种类", back: "向左滚动餐点种类", forward: "向右滚动餐点种类" },
  cat: {
    pizza: "披萨", burgers: "汉堡", sushi: "寿司", bubbleTea: "奶茶", pho: "越南河粉", dumplings: "饺子", ramen: "拉面", chicken: "炸鸡", tacos: "塔可",
    curry: "咖喱", salads: "沙拉", noodles: "面食", fries: "薯条", sandwiches: "三明治", bbq: "烧烤", dessert: "甜品", coffee: "咖啡", breakfast: "早餐",
  },
  chips: { label: "筛选", price: "$ 和 $$", clear: "全部清除" },
  ask: { picked: "您选了{food}。请告诉我们在哪里找。" },
  again: { title: "再来一单", action: "再点一次" },
  row: { previous: "上一组", next: "下一组" },
  quick: { title: "{minutes} 分钟内可自取" },
  cuisines: { title: "按菜系浏览" },
  band: {
    title: "想直接问？", lead: "DJL Order 可以在 ChatGPT 和 Claude 里使用。说出想吃什么、在哪里，然后在结账页面付款。",
    chatgpt: "ChatGPT", claude: "Claude", examples: "大家会这样问", pause: "暂停示例", play: "继续播放示例",
  },
  asks: {
    one: "两碗越南河粉，6 点自取", two: "四个人吃的披萨，$60 以内，配送", three: "M5V 附近现在有哪家饺子店开着？", four: "把我上次的奶茶再点一次",
    five: "15 分钟内能自取的素食午餐", six: "在我的购物车里加一杯可乐", seven: "今晚能送到 M5V 的清真餐厅", eight: "和两位朋友发起炸鸡拼单",
  },
  list: { all: "全部餐厅", near: "{place} 附近的{what}", nearYou: "您附近的{what}", matching: "符合条件的餐厅" },
  empty: { body: "换一种餐点，或清除筛选，查看您附近的所有餐厅。", reset: "显示全部餐厅" },
} as const satisfies CatalogShape<typeof source>;
