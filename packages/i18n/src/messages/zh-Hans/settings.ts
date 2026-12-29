// zh-Hans: 店铺设置。
import { cuisineTag } from "./cuisines.ts";

export const settings = {
  title: "设置",
  profile: { title: "店铺资料", hint: "顾客和 AI 助手看到的店铺信息。", name: "店名", description: "简介",
    descriptionHint: "最多 300 字。不能包含链接、电话或促销信息。", pickup: "自取说明", pickupHint: "告诉顾客在哪里取餐，例如“柜台在最里面，请按铃”。",
    cuisine: "菜系", cuisineHint: "最多选 5 个。", phone: "店铺电话", phoneHint: "司机和 DJL Order 会拨打此号码。更换后需要重新验证。", phoneOwner: "只有店主可以更改此号码。" },
  devices: { title: "接单屏幕", body: "所有打开“今日”或订单看板的屏幕。如果新订单到来时没有打开的屏幕，我们会发短信。", none: "还没有屏幕。在平板上打开订单看板，它就会出现在这里。", setUp: "把此屏幕设为门店平板", tablet: "门店平板", receiving: "正在接收订单", onShift: "当班中", lastSeen: "上次在线：{when}", never: "从未打开", remove: "移除", removeOne: "移除 {name}", removeTitle: "要移除 {name} 吗？", removeBody: "门店平板会立即退出登录。其他屏幕只会从列表中移除；要取消某人的权限，请修改团队。", setUpTitle: "把此屏幕用作门店平板吗？", setUpBody: "您将在此处退出登录。之后，此屏幕可以处理 {store} 的订单和售罄商品，但不能处理菜单、团队、收款或设置。如果丢失，请在这里移除。", setUpConfirm: "设置门店平板", loadFailed: "无法加载屏幕列表。" },
  delivery: { title: "外送", body: "修改只影响新订单，已下的订单不变。", loadFailed: "无法加载外送设置。", save: "保存外送设置", saved: "外送设置已保存", needOne: "自取和外送至少要开启一项，顾客才能下单。" },
  alerts: { title: "短信提醒", body: "有订单等待接单、漏单或店铺自动暂停时，我们会给这些号码发短信。", none: "还没有号码，短信会发到店铺电话。",
    label: "手机号码", add: "添加号码", added: "我们会给尾号 {last4} 发短信。", remove: "移除", removeOne: "移除尾号 {last4}", removed: "尾号 {last4} 不会再收到短信。",
    codeHint: "请输入发送到尾号 {last4} 的 6 位验证码。", check: "确认号码", already: "这个号码已经在接收短信了。",
    loadFailed: "无法加载号码。" },
  ordering: { title: "接单", hint: "订单如何到达以及需要多长时间。", prep: "通常备餐时间", prepUnit: "分钟", prepLabel: "通常备餐时间（分钟）",
    accept: "接单时限", acceptHint: "超时无人接单，订单将取消，顾客不会被扣款。", acceptUnit: "秒",
    minOrder: "起送金额", minOrderHint: "税费前金额。填 $0 表示不设起送。", pickupOn: "接受自取订单",
    callOn: "有订单等待时致电我们", callHint: "如果 90 秒内无人接单，店铺电话会响一次。" },
  readOnly: { title: "由 DJL Order 管理", status: "店铺状态", timezone: "时区", source: "订单发送到", sourceDirect: "本后台", sourcePos: "您的收银系统", location: "位置" },
  save: "保存修改", saved: "设置已保存", unsaved: "有未保存的修改", discard: "撤销修改",
  errors: { conflict: "其他人修改了设置。已加载最新版本，请检查后重新保存。", unsafe: "请删除文字中的链接、联系方式或指令。", invalid: "请检查标出的字段。" },
  cuisineTag,
} as const;
