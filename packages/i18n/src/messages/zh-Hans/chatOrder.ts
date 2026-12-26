// zh-Hans: customer site, new look: ordering in a chat assistant. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { chatOrder as source } from "../en-CA/chatOrder.ts";

export const chatOrder = {
  title: "在聊天中点餐",
  metaTitle: "在对话里点餐",
  metaDescription: "让 ChatGPT 或 Claude 帮您向本地餐厅点餐。餐厅原价，每单固定服务费 $1，付款始终在我们的页面完成。",
  examples: "大家会这样问", pause: "暂停示例", play: "播放示例", example: "示例",
  asks: {
    four: "两个人的饺子，M5V 附近自取", five: "四个人的披萨，$60 以内，配送到 M5V", six: "唐人街附近现在有什么可以自取？",
    seven: "King West 附近自取一份素食午餐", eight: "M5V 附近的珍珠奶茶，半糖",
  },
  how: {
    title: "怎么用",
    ask: { title: "说出想吃什么、在哪里", body: "给邮编或街区就够了。" },
    cart: { title: "助手准备购物车", body: "它会搜索正在营业的餐厅，并显示全价。" },
    pay: { title: "在我们的页面付款", body: "您会收到一个链接，填写信息并付款。" },
  },
} as const satisfies CatalogShape<typeof source>;
