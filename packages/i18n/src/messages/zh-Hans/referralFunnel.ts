// 抵扣金页面上邀请的进展（specs/09 §6.2）
import type { CatalogShape } from "../../translate/index.ts";
import type { referralFunnel as source } from "../en-CA/referralFunnel.ts";

export const referralFunnel = {
  title: "从邀请到抵扣金",
  hint: "最近 {days} 天内使用的邀请，以及每个邀请目前的进展。打开链接不会留下记录，所以第一步是加入。",
  period: { label: "时间范围", days: "{days} 天" },
  step: { JOINED: "通过链接加入", ORDER_COUNTED: "首单已计入", EARNED: "满一周，已获得抵扣金", PAID: "双方已发放" },
  rate: "上一步的 {rate}",
  waiting: { ORDER_COUNTED: "{count} 个尚无完成的订单", EARNED: "{count} 个在下单后的一周内", PAID: "{count} 个尚未发放" },
  ended: "{count} 个已结束",
  budget: "有 {count} 个未结束的邀请在等下个月的预算。",
  undone: "{count} 个在发放后因退款或争议被收回。",
  money: { title: "双方的抵扣金", earned: "已获得", waiting: "尚未发放", paid: "已发放", takenBack: "已收回" },
  refused: {
    title: "邀请结束的原因",
    none: "没有邀请在未发放抵扣金的情况下结束。",
    reason: {
      PHONE_NOT_CONFIRMED: "手机号未确认",
      FOOD_TOO_LITTLE: "首单金额不足",
      NOT_FIRST_ORDER: "不是首单",
      SAME_PERSON: "手机号、邮箱或银行卡与邀请人相同",
      SEEN_BEFORE: "手机号、邮箱或银行卡以前用过",
      OWN_RESTAURANT: "在该餐厅工作",
      LIMIT: "邀请人已达上限",
      EARNING_STOPPED: "其中一方已被停止获取",
      REFUNDED: "订单已退款或有争议",
      ACCOUNT_ENDED: "其中一个账户已关闭",
      ACCOUNT_DELETED: "账户已删除",
      STAFF: "由工作人员拒绝",
      OTHER: "其他原因",
    },
  },
  inviters: {
    title: "谁带来了新用户",
    hint: "只按名次列出，不显示姓名。邀请背后的人会在核对该邀请的地方显示。",
    summary: "共有 {total} 人邀请了朋友：{single} 人带来一位，{some} 人带来二至四位，{lots} 人带来五位或更多。",
    few: "满 {min} 人后才显示名次列表。人数更少时，名次会指向具体的人。",
    place: "名次", joined: "已加入", counted: "首单已计入", paid: "已发放", refused: "已结束", share: "占全部",
  },
  empty: { title: "这段时间内没有邀请被使用", body: "请选择更长的时间范围。" },
  problem: "这些数字未能加载，没有任何改动。",
} as const satisfies CatalogShape<typeof source>;
