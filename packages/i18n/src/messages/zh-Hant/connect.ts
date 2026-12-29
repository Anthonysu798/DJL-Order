// zh-Hant: machine-drafted, pending professional review (07 §8).
// /account/connect (06 §11): somebody lets ChatGPT or Claude use their account.
export const connect = {
  title: "連接 ChatGPT 或 Claude",
  lead: "允許您的助理使用這個 DJL Order 帳戶。",
  over: "這次連接已失效。請在您的助理中重新開始。",
  as: "您目前登入的帳戶是 {email}。",
  may: "它可以做什麼",
  can: { carts: "為您加入購物車並準備訂單", orders: "查看您的訂單及狀態", addresses: "使用您儲存的地址，但看不到街道" },
  never: "它不能變更您的帳戶，每次付款仍需要您親自點按。您可以隨時在助理中中斷連接。",
  action: "連接",
  stranger: "只有當您自己在助理中發起此操作時才繼續。下一頁會顯示是哪個應用程式在請求：只有是 ChatGPT 或 Claude 時才允許。如果是別人傳給您的連結，請關閉本頁。",
  again: "為了您的安全，連接助理前請重新登入一次。",
  againAction: "重新登入",
  failed: "操作沒有成功。請稍後再試。",
} as const;
