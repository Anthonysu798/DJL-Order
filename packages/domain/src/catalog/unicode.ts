// Unicode hygiene for untrusted merchant text (specs/02 §8 step 1, RT-002).

/** Bidi embedding/override/isolate controls: can make text display differently from what is stored. */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
/** Unicode "tag" characters (U+E0000–U+E007F) mirror ASCII invisibly: used to smuggle hidden prompts. */
const TAGS = /[\u{E0000}-\u{E007F}]/gu;
/** Invisible formatting characters. ZWJ and VS16 are handled separately so emoji sequences survive. */
// Combining marks (U+034F, Khmer U+17B4/5, variation selectors) are alternations, not class members, so no mark
// "attaches" to a neighbour inside the class. VS16 (U+FE0F) is kept here and handled by LONE_VS16 below.
const INVISIBLE = /[\u00AD\u115F\u1160\u180E\u200B\u200C\u2060-\u2064\u206A-\u206F\u3164\uFEFF\uFFA0]|\u034F|\u17B4|\u17B5|(?!\uFE0F)\p{Variation_Selector}/gu;
const LONE_ZWJ = /(?<!\p{Extended_Pictographic}\uFE0F?)\u200D|\u200D(?!\p{Extended_Pictographic})/gu;
const LONE_VS16 = /(?<!\p{Extended_Pictographic})\uFE0F/gu;
const CONTROL = /\p{Cc}/gu;

export interface UnicodeCleanResult {
  readonly text: string;
  readonly hadInvisible: boolean;
  readonly hadControl: boolean;
  readonly hadBidi: boolean;
  /** ASCII text hidden in tag characters, decoded so it can be screened. Empty if none. */
  readonly hiddenTagText: string;
}

export function decodeTagCharacters(input: string): string {
  let hidden = "";
  for (const ch of input.match(TAGS) ?? []) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0xe0020 && cp <= 0xe007e) hidden += String.fromCodePoint(cp - 0xe0000);
  }
  return hidden;
}

export function cleanUnicode(input: string): UnicodeCleanResult {
  const nfc = input.normalize("NFC");
  const hiddenTagText = decodeTagCharacters(nfc);
  const hadBidi = new RegExp(BIDI.source, "u").test(nfc);
  const hadControl = /(?![\n\t])\p{Cc}/u.test(nfc);
  let text = nfc.replace(TAGS, "").replace(BIDI, "");
  const beforeInvisible = text;
  text = text.replace(INVISIBLE, "").replace(LONE_ZWJ, "").replace(LONE_VS16, "");
  const hadInvisible = hiddenTagText.length > 0 || text !== beforeInvisible;
  text = text.replace(CONTROL, " ").replace(/\s+/gu, " ").trim();
  return { text, hadInvisible, hadControl, hadBidi, hiddenTagText };
}

// Look-alike letters mapped to Latin for screening only (never for stored text).
const CONFUSABLES: Readonly<Record<string, string>> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", ԁ: "d", һ: "h", ԛ: "q", ԝ: "w",
  к: "k", м: "m", т: "t", ӏ: "l", ɡ: "g", ο: "o", α: "a", ε: "e", ι: "i", ν: "v", ρ: "p", τ: "t", υ: "u", κ: "k", χ: "x",
  "’": "'", "‘": "'", "＇": "'",
};
const LEET: Readonly<Record<string, string>> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

/** Lower-cased, compatibility-folded, accent-free, confusable-folded copy used only to look for attacks. */
export function foldForScreening(text: string): string {
  const base = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return Array.from(base, (ch) => CONFUSABLES[ch] ?? ch).join("");
}

export function leetFold(folded: string): string {
  return Array.from(folded, (ch) => LEET[ch] ?? ch).join("");
}

/** Letters and digits only: defeats spacing tricks like "i g n o r e" or "i.g.n.o.r.e". */
export function compact(folded: string): string {
  return folded.replace(/[^\p{L}\p{N}]/gu, "");
}
