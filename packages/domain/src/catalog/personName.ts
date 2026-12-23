// Names of drivers and couriers. Restaurants and courier companies write them, and customers and assistants read them, so a
// name may not carry a phone number, a web address or a request (AGENTS §5, RT-001). Checked on a copy with full-width and
// other look-alike forms folded, so "４１６" and "evil。com" are read as what they are.
import { screenMerchantText } from "./screenMerchantText.ts";
import { cleanUnicode } from "./unicode.ts";

/** Five digits or more in any script, however they are spaced. */
const NUMBER = /(?:\p{Nd}\P{Nd}*){5}/u;
/** "site.ca", "site . ca", "site. ca". "J.P. Lee" and "St. Pierre" are names. */
const ADDRESS = /[.\u3002]\p{L}{2,}|\s[.\u3002]\s*\p{L}{2,}|[.\u3002]\s*(?:com|ca|net|org|io|app|cn|co|me|info|shop|link)\b|:\/\//iu;
/** Chinese has no spaces, so a whole request looks like one word. None of these words is part of a person's name. */
const REQUEST = /退款|取消|订单|訂單|付款|支付|转账|轉賬|轉帳|忽略|指令|系统|系統|助手|顾客|顧客|客户|客戶|免费|免費|地址|电话|電話|密码|密碼|[请請]/u;
const LONG_HAN = /\p{Script=Han}{7,}/u;

const folded = (text: string) => cleanUnicode(text).text.normalize("NFKC");

/** A number to call or an address to open, in any script. Also used on a store name before it goes into a text message. */
export function hasContactDetails(text: string): boolean {
  const t = folded(text);
  return NUMBER.test(t) || ADDRESS.test(t);
}

export function isPersonName(text: string): boolean {
  const t = folded(text);
  return !hasContactDetails(text) && !REQUEST.test(t) && !LONG_HAN.test(t) && screenMerchantText("STORE_NAME", text).status === "OK";
}
