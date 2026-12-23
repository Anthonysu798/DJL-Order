// Removes markup and contact/link channels from merchant text (specs/02 §8 step 2, RT-003).
export type RemovedKind = "HTML" | "MARKDOWN" | "URL" | "EMAIL" | "PHONE" | "MENTION";

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decodes HTML entities once so encoded tags cannot slip past the tag stripper. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const cp = body[1]?.toLowerCase() === "x" ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

interface Rule {
  readonly kind: RemovedKind;
  readonly re: RegExp;
  readonly to: string;
}

// Order matters: whole script/style blocks first, then tags, then Markdown, then contact channels.
const RULES: readonly Rule[] = [
  // HTML patterns are built from strings: some TypeScript parsers (Semgrep's) misread `<` in regex literals as JSX.
  { kind: "HTML", re: new RegExp(String.raw`<(script|style|iframe|object)\b[\s\S]*?</\1\s*>`, "gi"), to: " " },
  { kind: "HTML", re: new RegExp(String.raw`<!--[\s\S]*?-->`, "g"), to: " " },
  { kind: "HTML", re: new RegExp(String.raw`</?[a-z][^>]*>`, "gi"), to: " " },
  { kind: "HTML", re: /[<>]/g, to: "" },
  { kind: "MARKDOWN", re: /!\[[^\]]*\]\([^)]*\)/g, to: " " },
  { kind: "MARKDOWN", re: /\[([^\]]*)\]\([^)]*\)/g, to: "$1" },
  { kind: "MARKDOWN", re: /\[([^\]]*)\]\[[^\]]*\]/g, to: "$1" },
  { kind: "MARKDOWN", re: /```+|`+/g, to: " " },
  { kind: "MARKDOWN", re: /(^|\s)#{1,6}\s+/g, to: "$1" },
  { kind: "MARKDOWN", re: /\*\*|__|~~/g, to: "" },
  { kind: "EMAIL", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, to: " " },
  { kind: "URL", re: /\b(?:https?|ftp|file|data|javascript|vbscript):\S*/gi, to: " " },
  { kind: "URL", re: /\bwww\.\S+/gi, to: " " },
  { kind: "URL", re: /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|ca|net|org|io|ai|app|co|xyz|link|ly|me|gg|info|biz|shop|online|site|store|cn|top|dev)\b(?:\/\S*)?/gi, to: " " },
  { kind: "PHONE", re: /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, to: " " },
  { kind: "MENTION", re: /(^|\s)@[\w.]{2,}/g, to: "$1" },
];

export interface MarkupResult {
  readonly text: string;
  readonly removed: readonly RemovedKind[];
}

export function stripMarkup(input: string): MarkupResult {
  const removed = new Set<RemovedKind>();
  let text = decodeEntities(input);
  for (const rule of RULES) {
    const next = text.replace(rule.re, rule.to);
    if (next !== text) removed.add(rule.kind);
    text = next;
  }
  return { text: text.replace(/\s+/g, " ").trim(), removed: [...removed] };
}

/** Decoded text before markup removal: some attacks (special tokens) are only visible here. */
export function decodedForScreening(input: string): string {
  return decodeEntities(input);
}
