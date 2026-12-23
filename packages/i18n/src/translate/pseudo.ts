// Pseudo-locale `en-XA` (07 §8): accented, ~35 % longer English. Shows hard-coded strings (they stay plain) and truncation
// in QA and tests. Only literal text is transformed; variable values (names, prices) are left as they are.
const ACCENTED: Readonly<Record<string, string>> = {
  a: "á", b: "ƀ", c: "ç", d: "ð", e: "é", f: "ƒ", g: "ĝ", h: "ĥ", i: "í", j: "ĵ", k: "ķ", l: "ļ", m: "ɱ", n: "ñ", o: "ó", p: "þ",
  q: "ǫ", r: "ŕ", s: "š", t: "ţ", u: "ú", v: "ṽ", w: "ŵ", x: "ẋ", y: "ý", z: "ž",
  A: "Á", B: "Ɓ", C: "Ç", D: "Ð", E: "É", F: "Ƒ", G: "Ĝ", H: "Ĥ", I: "Í", J: "Ĵ", K: "Ķ", L: "Ļ", M: "Ṁ", N: "Ñ", O: "Ó", P: "Þ",
  Q: "Ǫ", R: "Ŕ", S: "Š", T: "Ţ", U: "Ú", V: "Ṽ", W: "Ŵ", X: "Ẋ", Y: "Ý", Z: "Ž",
};
export const PSEUDO_OPEN = "⟦";
export const PSEUDO_CLOSE = "⟧";

export function pseudoText(text: string): string {
  let out = "";
  let letters = 0;
  for (const ch of text) {
    const mapped = ACCENTED[ch];
    if (mapped) letters++;
    out += mapped ?? ch;
  }
  return out + "~".repeat(Math.ceil(letters * 0.35));
}
