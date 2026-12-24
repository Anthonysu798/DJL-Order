// zh-Hant — MACHINE-DRAFTED, not yet reviewed.
// Legal pages (07 UX-010, 10 §7.1), read only by server components so the text never reaches the browser bundle.
// TODO(legal): counsel must review before launch: PIPEDA, Law 25, CASL, provincial consumer law, limitation of liability.
export const legal = {
  draft: "這是草稿，尚未經過律師審閱，上線前可能修改。",
  version: "版本 {version}",
  older: "這是版本 {version}，現已被取代。如果您的收據寫的是這個版本，這就是您當時同意的內容。",
  olderGone: "版本 {version} 是舊版本，原文已不在此處。以下是目前內容。",
  terms: {
    title: "使用條款", lead: "簡單來說：您向餐廳購買，DJL Order 負責下單。",
    seller: { title: "您向誰購買", body: "餐廳向您出售食物並收款。餐廳是登記商家，收據上顯示的是餐廳名稱。" },
    platform: { title: "DJL Order 做什麼", body: "DJL Order 展示菜單，把訂單轉給餐廳，並在您需要外送時安排外送員。我們不是餐廳，也不製作食物。" },
    price: { title: "您要付什麼", body: "您支付餐廳菜單價、稅、固定 $1.00 的 DJL Order 費用，需要外送時再加外送方的費用。付款前會顯示完整總額。小費可自由決定，預設為無，全部歸外送員。" },
    charge: { title: "什麼時候扣款", body: "下單時，我們會在您的卡上預先授權。餐廳接單後才會扣款。如果餐廳拒單或未及時回應，預先授權會釋放。" },
    cancel: { title: "改變主意", body: "餐廳接單前可以免費取消。接單後廚房已經開始製作，請聯絡餐廳或我們。退款頁面說明了後續處理。" },
    delivery: { title: "外送", body: "由獨立外送公司或餐廳自己的司機送達。時間為預估。請確保您填寫的地址和電話能聯絡到人。" },
    allergens: { title: "過敏原", body: "過敏原資料由餐廳提供，可能不完整。如果過敏嚴重，請在下單前致電餐廳。" },
    assistants: { title: "透過 ChatGPT 或 Claude 訂餐", body: "由助理代您訂餐時，同樣適用這些條款。助理可能出錯，付款前請在我們的頁面上核對餐點和總額。" },
    fairUse: { title: "合理使用", body: "請勿建立虛假訂單、大量複製我們的內容，或繞過安全措施和限制。我們可能停止為這類帳戶服務。" },
    law: { title: "適用法律", body: "適用安大略省法律，以及您所在省份的消費者保護規定。" },
  },
  privacy: {
    title: "隱私", lead: "我們收集什麼、為什麼收集，以及您可以要求我們做什麼。",
    collect: { title: "我們收集什麼", body: "訂餐需要姓名、電子郵件或電話、所點餐點以及付款狀態。外送還需要地址。信用卡資料直接交給 Stripe，我們看不到完整卡號。" },
    assistants: { title: "來自 ChatGPT 或 Claude", body: "我們只接收訂餐所需的資料，例如郵遞區碼和您點的餐點。我們不保存您的對話，也不透過助理接收街道地址或精確位置。" },
    use: { title: "我們如何使用", body: "用於處理訂餐、寄送收據和更新、防止詐騙，以及履行法律和稅捐義務。我們不建立廣告檔案。行銷訊息須先得到您的明確同意。" },
    share: { title: "誰會收到", body: "您訂餐的餐廳、負責付款的 Stripe、為我們寄送郵件和簡訊的服務，以及外送公司。我們不出售個人資料。" },
    keep: { title: "保存多久", body: "訂單紀錄按稅法要求保存，其餘資料在不再需要時刪除或匿名化。聯絡方式和地址均已加密。" },
    choices: { title: "您可以要求什麼", body: "您可以要求查看、更正或刪除您的資料，或撤回同意。部分訂單紀錄因稅捐原因必須保留。" },
    cookies: { title: "Cookie", body: "我們只使用網站必需的 Cookie：語言、登入和進行中的結帳。購物車保存在您自己的瀏覽器裡。沒有廣告追蹤。" },
    contact: { title: "聯絡我們", body: "隱私方面的問題或請求，請寫信至 {email}。" },
  },
  refunds: {
    title: "退款與取消", lead: "計畫有變或出了問題時，您的錢會怎樣處理。",
    before: { title: "餐廳接單前", body: "在訂單頁面取消即可。您不會被扣款，卡上的預先授權會釋放。" },
    after: { title: "餐廳接單後", body: "廚房已經開始製作，因此不會自動退款。如果由餐廳取消，您會收到全額退款，包括 DJL Order 費用。" },
    wrong: { title: "漏送、送錯或未送達", body: "請在訂單頁面告訴我們。我們會向餐廳或外送員核實，並退還出錯的部分及其稅金。" },
    amount: { title: "可能無法退款的情況", body: "如果地址或電話有誤、聯絡不到人，或自取餐點無人領取，通常無法退款。" },
    timing: { title: "需要多久", body: "退款會退回您付款的卡。銀行通常在 5 到 10 個工作日內顯示。" },
    contact: { title: "聯絡我們", body: "請寫信至 {email} 並附上訂單編號。請勿提供卡號。" },
  },
  accessibility: {
    title: "無障礙", lead: "每個人都應該能順利訂餐。",
    goal: { title: "我們的目標", body: "本網站按 WCAG 2.2 AA 級標準建置。" },
    how: { title: "我們如何檢查", body: "每個頁面都會測試鍵盤操作、對比度、標籤、文字大小和減少動態效果，涵蓋淺色、深色和每種語言。" },
    gaps: { title: "已知不足", body: "菜單由餐廳撰寫，部分描述可能不夠清楚。法文和繁體中文內容仍待專業審校。" },
    contact: { title: "告訴我們哪裡不好用", body: "請寫信至 {email}，說明是哪個頁面，以及您使用的裝置或輔助技術。您也可以透過電子郵件向我們提問。" },
  },
} as const;
