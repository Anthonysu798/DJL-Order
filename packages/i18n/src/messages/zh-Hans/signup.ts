// zh-Hans: customer site, new look: sign up. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signup as source } from "../en-CA/signup.ts";

export const signup = {
  title: "创建账户",
  lastStep: "最后一步",
  heading: "完成您的账户",
  lead: "请填写姓名，方便餐厅知道订单是谁的。",
  emailKind: "电子邮箱",
  verified: "已验证",
  firstName: "名",
  lastName: "姓",
  label: { title: "餐厅会看到", empty: "您的姓名", kind: "订单标签" },
  offers: { title: "通过邮件向我发送 DJL Order 的优惠", note: "可选。您可以随时退订。" },
  submit: "创建账户",
  creating: "正在创建您的账户",
  agree: "创建账户即表示您同意{terms}和{privacy}。",
  offersUnsaved: "您已登录。接收优惠的选择没有保存成功：您可以在账户中开启。",
  continue: "继续",
  errors: {
    first: "请输入您的名。",
    last: "请输入您的姓。",
    name: "请检查姓名后再试。",
    generic: "账户没有创建成功。请再试一次。",
  },
} satisfies CatalogShape<typeof source>;
