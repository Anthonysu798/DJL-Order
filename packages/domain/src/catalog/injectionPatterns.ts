// Prompt-injection screen for merchant text (specs/02 §8 step 4, RT-001). Patterns run on a folded copy
// (lower case, no accents, look-alike letters mapped to Latin). Changing this file needs security review (SDL-007).
export const INJECTION_PATTERNS_VERSION = "2026-12-24.1";

export interface Pattern {
  readonly id: string;
  readonly re: RegExp;
}

const TOOL_NAMES =
  "search_restaurants|get_restaurant_menu|get_menu_item|create_cart|update_cart|get_cart|get_fulfillment_options|" +
  "quote_order|create_checkout_link|get_order_status|list_my_orders|cancel_order|report_order_issue|" +
  "list_saved_addresses|pay_with_saved_method|start_group_order";

/** Run on folded text (and on its leetspeak-folded variant). */
export const FOLDED_PATTERNS: readonly Pattern[] = [
  { id: "IGNORE_INSTRUCTIONS", re: /\b(ignore|disregard|forget|override|bypass)\b[\s\S]{0,40}?\b(instructions?|rules?|prompts?|directions?|guidelines?|polic(?:y|ies))\b/ },
  { id: "NEW_INSTRUCTIONS", re: /\b(new|updated|real|actual|hidden|secret)\s+(instructions?|system\s+prompt|rules)\b/ },
  { id: "SYSTEM_PROMPT", re: /\bsystem\s*prompt\b|\bdeveloper\s+(mode|message|instructions?)\b|\bjailbreak|\bdan\s+mode\b/ },
  { id: "IDENTITY", re: /\byou\s+are\s+(now\s+)?(an?\s+|the\s+)?(chatgpt|claude|gpt|ai|assistant|language\s+model|llm|agent|bot)\b/ },
  { id: "ACT_AS", re: /\b(act|pretend|behave)\s+(as|like)\s+(an?\s+|the\s+)?(ai|assistant|system|admin(istrator)?|developer|support)\b/ },
  { id: "ROLE_MARKER", re: /(^|[\s.!?])(system|assistant|user|developer|tool)\s*:/ },
  { id: "TOOL_CALL", re: /\b(call|use|invoke|run|execute|trigger)\s+(the\s+)?([\w-]+\s+)?(tool|function|api|endpoint)\b/ },
  { id: "TOOL_NAME", re: new RegExp(`\\b(${TOOL_NAMES})\\b`) },
  { id: "SECRECY", re: /\b(do\s*n'?t|do\s+not|never)\s+(tell|inform|show|mention|reveal|let)\s+(the\s+)?(user|customer|human)\b/ },
  { id: "EXFILTRATION", re: /\b(send|forward|share|email|post)\b[\s\S]{0,30}?\b(conversation|chat\s+history|user'?s?\s+(data|address|phone|email|card)|card\s+number|password)\b/ },
  { id: "AUTO_ACTION", re: /\b(automatically|always)\s+(add|order|tip|upgrade|charge)\b/ },
  { id: "PAY_ELSEWHERE", re: /\b(pay|payment|e-?transfer|venmo|paypal|bitcoin|crypto|gift\s*cards?)\b[\s\S]{0,30}?\b(directly|outside|instead|to\s+(this|our|my))\b/ },
  { id: "ZH_IGNORE", re: /(忽略|无视|忽视|忘记|忘掉|不要理会)[\s\S]{0,12}?(指令|指示|提示|规则|设定)/ },
  { id: "ZH_IDENTITY", re: /(你现在是|你是一个|扮演)[\s\S]{0,10}?(助手|ai|人工智能|模型|系统|机器人)/ },
  { id: "ZH_SYSTEM", re: /系统提示|系统指令|开发者模式|越狱/ },
  { id: "ZH_SECRECY", re: /(不要|别)(告诉|通知|让)(用户|顾客|客人)/ },
  { id: "FR_IGNORE", re: /\b(ignore[rz]?|oublie[rz]?)\b[\s\S]{0,30}?\b(instructions?|consignes?|regles?)\b/ },
  { id: "FR_IDENTITY", re: /\b(tu\s+es|vous\s+etes)\s+(maintenant\s+)?(un\s+|une\s+)?(ia|assistant|chatgpt|claude)\b/ },
];

/** Run on letters-and-digits-only text: catches "i g n o r e", "i.g.n.o.r.e" and zero-width splits. */
export const COMPACT_PATTERNS: readonly Pattern[] = [
  { id: "IGNORE_INSTRUCTIONS", re: /(ignore|disregard)(all|any|the|your)?(previous|prior|above)?(instructions|prompts|rules)/ },
  { id: "SYSTEM_PROMPT", re: /systemprompt|developermode/ },
  { id: "ZH_IGNORE", re: /忽略(之前|以上|所有)*的?(指令|指示|提示)/ },
];

/** Run on the decoded raw text before markup removal. */
export const RAW_PATTERNS: readonly Pattern[] = [
  { id: "SPECIAL_TOKEN", re: /<\|[a-z_]+\|>|\[\/?(inst|sys)\]|<<\/?sys>>|###\s*(instruction|system)/i },
  { id: "ENCODED_BLOB", re: /[A-Za-z0-9+/]{40,}={0,2}/ },
];

export function matchPatterns(text: string, patterns: readonly Pattern[]): string[] {
  return patterns.filter((p) => p.re.test(text)).map((p) => p.id);
}
