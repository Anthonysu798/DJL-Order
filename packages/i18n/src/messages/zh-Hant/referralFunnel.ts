// 折抵金頁面上邀請的進展（specs/09 §6.2）
import type { CatalogShape } from "../../translate/index.ts";
import type { referralFunnel as source } from "../en-CA/referralFunnel.ts";

export const referralFunnel = {
  title: "從邀請到折抵金",
  hint: "最近 {days} 天內使用的邀請，以及每個邀請目前的進展。開啟連結不會留下紀錄，所以第一步是加入。",
  period: { label: "時間範圍", days: "{days} 天" },
  step: { JOINED: "透過連結加入", ORDER_COUNTED: "首單已計入", EARNED: "滿一週，已獲得折抵金", PAID: "雙方已發放" },
  rate: "上一步的 {rate}",
  waiting: { ORDER_COUNTED: "{count} 個尚無完成的訂單", EARNED: "{count} 個在下單後的一週內", PAID: "{count} 個尚未發放" },
  ended: "{count} 個已結束",
  budget: "有 {count} 個未結束的邀請在等下個月的預算。",
  undone: "{count} 個在發放後因退款或爭議被收回。",
  money: { title: "雙方的折抵金", earned: "已獲得", waiting: "尚未發放", paid: "已發放", takenBack: "已收回" },
  refused: {
    title: "邀請結束的原因",
    none: "沒有邀請在未發放折抵金的情況下結束。",
    reason: {
      PHONE_NOT_CONFIRMED: "手機號碼未確認",
      FOOD_TOO_LITTLE: "首單金額不足",
      NOT_FIRST_ORDER: "不是首單",
      SAME_PERSON: "手機號碼、電子郵件或卡片與邀請人相同",
      SEEN_BEFORE: "手機號碼、電子郵件或卡片以前用過",
      OWN_RESTAURANT: "在該餐廳工作",
      LIMIT: "邀請人已達上限",
      EARNING_STOPPED: "其中一方已被停止獲取",
      REFUNDED: "訂單已退款或有爭議",
      ACCOUNT_ENDED: "其中一個帳戶已關閉",
      ACCOUNT_DELETED: "帳戶已刪除",
      STAFF: "由工作人員拒絕",
      OTHER: "其他原因",
    },
  },
  inviters: {
    title: "誰帶來了新用戶",
    hint: "只按名次列出，不顯示姓名。邀請背後的人會在核對該邀請的地方顯示。",
    summary: "共有 {total} 人邀請了朋友：{single} 人帶來一位，{some} 人帶來二至四位，{lots} 人帶來五位或更多。",
    few: "滿 {min} 人後才顯示名次列表。人數更少時，名次會指向具體的人。",
    place: "名次", joined: "已加入", counted: "首單已計入", paid: "已發放", refused: "已結束", share: "佔全部",
  },
  empty: { title: "這段時間內沒有邀請被使用", body: "請選擇更長的時間範圍。" },
  problem: "這些數字未能載入，沒有任何改動。",
} as const satisfies CatalogShape<typeof source>;
