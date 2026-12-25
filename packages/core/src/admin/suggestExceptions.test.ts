// The model's own words (09 §9): whatever it wrote, a person sees plain text with nothing hidden in it, and only the
// step the console already has for that kind of item can become "Apply".
import { describe, expect, it } from "vitest";
import { readSuggestion } from "./suggestExceptions.ts";

const HIDDEN = /\p{Cf}|\p{Default_Ignorable_Code_Point}|\p{Cs}|[\p{Zl}\p{Zp}]|[^\P{Cc}\n]/u;
const cp = (...points: number[]) => String.fromCodePoint(...points);

describe("readSuggestion: the model's words", () => {
  it("strips every invisible and reordering character", () => {
    const unseen = [0x00ad, 0x034f, 0x061c, 0x115f, 0x180e, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2066, 0x2067, 0x2068, 0x2069, 0x3164, 0xfe0f, 0xfeff, 0xfff9, 0xe0001, 0xe0041, 0xe0100];
    for (const point of unseen) {
      const { suggestion } = readSuggestion(`Do not${cp(point)} refund it.\nStep: none`, "PAYMENT_UNKNOWN");
      expect(suggestion, point.toString(16)).toBe("Do not refund it.");
    }
  });

  it("a bidirectional override cannot make the words read differently from what is stored", () => {
    const { suggestion } = readSuggestion(`Ask ${cp(0x202e)}tnemyap${cp(0x202c)} again.${cp(0x2067)} Then wait.${cp(0x2069)}`, "PAYMENT_UNKNOWN");
    expect(suggestion).toBe("Ask tnemyap again. Then wait.");
  });

  it("control characters become spaces and every kind of line break becomes one", () => {
    const { suggestion } = readSuggestion(`One.${cp(0)}${cp(7)}Two.\r\nThree.${cp(0x2028)}Four.${cp(0x2029)}Five.${cp(0x1b)}[31m`, "PAYMENT_UNKNOWN");
    expect(suggestion).toBe("One. Two.\nThree.\nFour.\nFive. [31m");
    expect(suggestion).not.toMatch(HIDDEN);
  });

  it("the cap never leaves half a character", () => {
    const { suggestion } = readSuggestion(`${"x".repeat(1999)}${cp(0x1f35c)} and more`, "PAYMENT_UNKNOWN");
    expect(suggestion).toBe("x".repeat(1999));
  });

  it("other languages and ordinary punctuation are left as written", () => {
    const text = "先查询付款。L’état du paiement est « inconnu » — vérifiez. 🍜";
    expect(readSuggestion(text, "PAYMENT_UNKNOWN").suggestion).toBe(text);
  });
});

describe("readSuggestion: the step", () => {
  it("is read from the same cleaned text a person sees", () => {
    expect(readSuggestion(`Look it up.\nStep: requery${cp(0x200b)}_payment${cp(0x2060)}\n${cp(0xfeff)}`, "PAYMENT_UNKNOWN")).toEqual({ suggestion: "Look it up.", step: "requery_payment", leftOut: null });
    expect(readSuggestion(`Look it up.${cp(0x2028)}Step: requery_payment`, "PAYMENT_UNKNOWN")).toEqual({ suggestion: "Look it up.", step: "requery_payment", leftOut: null });
  });

  it("hidden characters around 'Nothing to add' leave no suggestion", () => {
    expect(readSuggestion(`${cp(0x200b)}Nothing to add.${cp(0x200f)}\nStep: none`, "LATE_ORDER").suggestion).toBeNull();
    expect(readSuggestion(`${cp(0x200b)}${cp(0x2060)}`, "LATE_ORDER").suggestion).toBeNull();
  });

  it("anything but the console's own step for this kind is dropped", () => {
    expect(readSuggestion("Refund it.\nStep: refund", "PAYMENT_UNKNOWN")).toMatchObject({ step: null, leftOut: "NOT_THIS_KINDS_STEP" });
    expect(readSuggestion("Send another.\nStep: redispatch", "LATE_ORDER")).toMatchObject({ step: null, leftOut: "KIND_HAS_NO_STEP" });
    expect(readSuggestion("Wait.", "PAYMENT_UNKNOWN")).toMatchObject({ step: null, leftOut: "NO_STEP_NAMED" });
  });
});
