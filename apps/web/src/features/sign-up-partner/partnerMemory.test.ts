import { describe, expect, it } from "vitest";
import { forgetPartner, partnerIn, rememberedPartner, rememberPartner } from "./partnerMemory.ts";

const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
const DAY = 86_400_000;

describe("the partner whose link an owner signed up through", () => {
  it("only partners we know", () => {
    expect([partnerIn("deliverect"), partnerIn(["deliverect", "x"]), partnerIn("somebody"), partnerIn(undefined)]).toEqual(["deliverect", "deliverect", null, null]);
  });
  it("is kept until the store is created, at most 30 days", () => {
    const s = box();
    expect(rememberedPartner(0, s)).toBeNull();
    rememberPartner("deliverect", 0, s);
    expect(rememberedPartner(29 * DAY, s)).toBe("deliverect");
    expect(rememberedPartner(30 * DAY, s)).toBeNull();
    forgetPartner(s);
    expect(rememberedPartner(1, s)).toBeNull();
    s.setItem("maple.signup.via", "not json");
    expect(rememberedPartner(1, s)).toBeNull();
  });
});
