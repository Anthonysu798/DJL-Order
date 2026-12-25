// zh-Hant (Traditional Chinese): machine-drafted, pending professional review (07 §8).
// 菜單編輯器。
import { allergen } from "./allergens.ts";

export const menu = {
  title: "菜單",
  live: "線上菜單 · 第 {version} 版",
  draftChanges: "{count} 處未發布的變更",
  noChanges: "沒有未發布的變更",
  inReview: "等待 DJL Order 審核後上線",
  actions: {
    publish: "發布菜單", check: "檢查菜單", discard: "捨棄變更", addItem: "新增品項", addCategory: "新增分類",
    save: "儲存品項", archive: "從菜單移除", soldOut: "售完", available: "有供應", preview: "預覽",
  },
  names: { title: "其他語言的名稱", hint: "使用該語言的顧客會先看到這個名稱，下方顯示您的原名。留空則只顯示原名。廚房單據一律列印原名。" },
  categories: { edit: "編輯分類", save: "儲存分類", served: "什麼時候供應？", servedAlways: "營業時間內全天", servedAt: "僅在特定時段", servedHint: "其他時間顧客可以看到這些菜品，但不能下單。", addTime: "再加一個時段", removeTime: "刪除時段 {number}", timeNumber: "時段 {number}", from: "從", to: "到", problem: { needsName: "請填寫分類名稱。", needsTime: "請填寫每個時段的開始和結束時間。", needsDay: "每個時段至少選擇一天。", sameTimes: "開始和結束時間不能相同。" },
    add: "新增分類", firstHint: "先建立一個分類，例如「麵食」或「飲品」。品項放在分類裡。", name: "分類名稱", create: "建立分類", label: "分類", all: "全部品項", items: "{count} 個品項", empty: "還沒有分類" },
  items: {
    label: "品項", search: "尋找品項", empty: "此分類還沒有品項。", noMatch: "沒有與「{query}」相符的品項。",
    soldOutToday: "今日售完", soldOutUntil: "售完至 {time}", soldOutIndefinite: "售完，需手動恢復",
    options: "{count} 組選項", needsFix: "需要修正",
  },
  editor: {
    pickItem: "選擇一個品項進行編輯，或新增品項。",
    newItem: "新品項", name: "名稱", description: "描述", descriptionHint: "顧客和 AI 助理會看到。最多 600 字；不能包含連結或電話號碼。",
    price: "價格", priceHint: "店內價格。DJL Order 上的價格必須與店內相同。",
    tax: "稅務類別", category: "分類", maxQty: "每張訂單上限", spice: "辣度", spiceNone: "不辣",
    dietary: "飲食標籤", groups: "選項組", noGroups: "未加入選項組。",
    allergens: "過敏原", allergensHint: "有過敏的顧客依賴這些資訊。如果不確定，請選擇「不確定」。",
    allergensPick: "請至少勾選一項。在此之前，會提示顧客詢問餐廳。",
    allergensUnknown: "不確定", allergensNone: "都不含", allergensSome: "含有…",
    saved: "已儲存為草稿", closeEditor: "關閉品項",
  },
  taxCategory: {
    PREPARED_FOOD: "熟食", BEVERAGE: "飲品", ZERO_RATED_GROCERY: "食品雜貨（零稅率）", EXEMPT: "免稅",
    ALCOHOL: "酒類（不允許）", CANNABIS: "大麻（不允許）", TOBACCO: "菸草（不允許）",
  },
  taxHint: "大部分餐點屬於「熟食」，飲料通常選「飲品」。DJL Order 暫不支援銷售酒類。",
  dietary: {
    VEGAN: "純素", VEGETARIAN: "素食", HALAL: "清真", KOSHER: "猶太潔食", GLUTEN_FREE_INGREDIENTS: "無麩質食材",
    DAIRY_FREE: "無乳製品", NUT_FREE_KITCHEN_CLAIM: "無堅果廚房",
  },
  allergen,
  library: {
    title: "選項組", open: "選項組（{quantity}）", body: "選項組只需建立一次，例如甜度或加料，然後可加到任何餐點。", empty: "還沒有選項組。", add: "新增選項組", editOne: "編輯{name}", usedBy: "{count, plural, =0 {尚未用於任何餐點} other {用於 # 個餐點}}", name: "選項組名稱", nameHint: "顧客會看到，例如「甜度」。", rule: "顧客可以選幾項？", min: "最少", max: "最多", perOption: "每項最多", options: "選項", optionName: "選項名稱", optionNumber: "選項 {number}", extraFor: "{name}的加價", extraHint: "不加價就留空。", removeOption: "移除{name}", addOption: "新增選項", save: "儲存選項組", attach: "加入選項組", detach: "從此餐點移除{name}", makeFirst: "請先在「選項組」中建立一個。",
    allergens: "過敏原：{answer}",
    allergensFor: "{name}的過敏原",
    problem: { needsName: "請填寫選項組名稱。", needsOption: "請至少加入一個選項。", optionName: "請填寫每個選項的名稱。", optionPrice: "請輸入加價，例如 0.75，或留空。", rule: "這些數字不相符：顧客必須能選到這麼多項。" },
  },
  order: { categories: "調整分類順序", items: "調整餐點順序", save: "儲存順序" },
  groupRule: { exactly: "顧客必須選 {count} 項", upTo: "顧客最多可選 {count} 項", range: "顧客可選 {min}–{max} 項", atLeast: "顧客至少要選 {min} 項" },
  publish: {
    title: "發布菜單", ready: "檢查通過。顧客和 AI 助理將在一分鐘內看到新菜單。",
    blocked: "發布前請先修正", warnings: "建議檢查（不影響發布）",
    priceJumps: "價格變動較大，請逐項確認", confirmJump: "是的，價格正確",
    confirm: "發布 {count} 處變更", done: "菜單已發布", noop: "沒有變動，線上菜單已是最新。",
    review: "已提交 DJL Order 快速審核，通常一天內核准後上線。",
  },
  issue: {
    NO_PRICE: "請填寫價格", PRICE_OUT_OF_RANGE: "價格需介於 $0 到 $1,000 之間", NO_TAX_CATEGORY: "請選擇稅務類別",
    RESTRICTED_ITEM: "DJL Order 不能銷售酒類、大麻和菸草", BAD_GROUP_BOUNDS: "選項組規則不一致",
    DUPLICATE_STABLE_KEY: "有兩個項目的編號相同", EMPTY_MENU: "至少新增一個品項", UNSAFE_TEXT: "請刪除連結、聯絡方式或指令性文字",
    NESTING_TOO_DEEP: "選項的巢狀層級過多", UNKNOWN_REFERENCE: "引用了已不存在的內容",
    NO_IMAGE: "沒有照片", NO_DESCRIPTION: "沒有描述", ALLERGENS_MOSTLY_UNKNOWN: "大部分品項的過敏原為「不確定」",
    PRICE_JUMP: "價格變動超過 30%", LONG_NAME: "名稱較長，手機上可能顯示不完整",
  },
  photo: {
    label: "照片", add: "為這道菜加入照片", drop: "放開即可上傳", uploading: "正在上傳…", ready: "照片已就緒。儲存後加入草稿。", choose: "選擇照片", replace: "更換", remove: "移除照片", alt: "{name}的照片", hint: "把圖片拖到這裡、貼上，或選擇檔案。支援 JPEG、PNG 或 WebP，最大 10 MB。", rights: "只上傳您擁有或有權使用的照片。", none: "還沒有照片",
    problem: { full: "這家餐廳儲存的照片已達上限。不在菜單上的照片會在 30 天後清除。", wrongType: "這個檔案不是 JPEG、PNG 或 WebP 圖片。", tooBig: "這張圖片超過 10 MB，請選一張小一點的。", notPhoto: "無法把這個檔案讀取為圖片，請換一張。", tooMany: "一次上傳的照片太多。請過幾分鐘再試。", offline: "您目前離線，照片沒有上傳。", failed: "照片沒有上傳，請再試一次。" },
  },
  csv: {
    open: "上傳試算表", title: "上傳菜單", body: "用 Excel、Numbers 或 Google 試算表填寫範本，另存為 CSV，然後在這裡上傳。內容會先進入草稿，發布之前顧客看不到。",
    template: "下載範本", choose: "選擇 CSV 檔案", busy: "正在讀取檔案…", fileName: "maple-menu.csv",
    howTitle: "規格與選項", howSizes: "加價請用加號書寫。price 一欄填寫最小規格的價格。", howGroups: "括號裡的數字表示顧客選幾個：(1) 表示必須選一個，(0-3) 表示最多選三個。", howAgain: "修改後可以重新上傳。分類和名稱相同的品項會更新，不會刪除任何內容。",
    sample: { category: "麵食", item: "牛肉麵", description: "慢燉湯底，手工拉麵", sizes: "規格: 普通 | 大份 +3.00", groups: "辣度 (1): 微辣 | 特辣; 加料 (0-2): 雞蛋 +2.00 | 青菜 +2.50", drinks: "飲品", drink: "茉莉花茶" },
    done: "新增 {added} 個品項，更新 {updated} 個。請檢查後發布。",
    none: "沒有新增任何品項。請修改以下各列後重新上傳。",
    skipped: "有 {count} 列沒有匯入", skippedHint: "請在檔案中修改後重新上傳。", row: "第 {line} 列，{column}", more: "還有更多。請先修改以上各列。",
    problem: {
      MISSING: "此處不能為空", BAD_PRICE: "請填寫價格，例如 12.50", PRICE_OUT_OF_RANGE: "價格過高或過低", BAD_OPTIONS: "請按範本書寫，例如 小 | 大 +1.50",
      UNKNOWN_VALUE: "只能使用範本中的詞", RESTRICTED_ITEM: "DJL Order 不能銷售酒類、大麻和菸草", BAD_LINK: "請使用以 https 開頭的完整連結",
      UNSAFE_TEXT: "請刪除連結、聯絡方式或指令性文字", DUPLICATE_ITEM: "檔案中已有這個品項", TOO_MANY: "選項太多", TOO_LONG: "文字太長",
    },
    file: {
      tooBig: "檔案超過 2 MB。請刪除菜單以外的內容。", CSV_ENCODING: "無法讀取這個檔案。在 Excel 中儲存時請選擇「CSV UTF-8」。", CSV_EMPTY: "檔案中沒有品項。",
      CSV_TOO_MANY_ROWS: "一個檔案最多 1,000 個品項。", CSV_BROKEN_QUOTES: "檔案中有一個引號沒有閉合。請從試算表軟體重新儲存。",
      CSV_MISSING_COLUMNS: "第一列必須有 category、item_name 和 price 三欄。請從範本開始填寫。", CSV_MENU_TOO_LARGE: "加上現有菜單後超出上限：最多 1,000 個品項、100 個分類和 200 個選項群組。",
      tooMany: "上傳次數過多。請等幾分鐘再試。",
    },
  },
  errors: {
    conflict: "有其他人修改了菜單。已載入最新版本，請重新進行最後一次修改。",
    managersOnly: "只有經理和店主可以編輯菜單。您仍可以將品項設為售完。",
    invalidPrice: "請輸入價格，例如 12.50",
  },
  soldOut: { menuFor: "將{name}設為售完", restoreFor: "{name}恢復供應", menu: "設為售完", today: "今天剩餘時間", indefinite: "直到我手動恢復", restore: "恢復供應" },
} as const;
