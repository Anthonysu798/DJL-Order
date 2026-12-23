import { describe, expect, it } from "vitest";
import { emptyAddress, normalizePostal, validateAddress } from "./addressForm.ts";

const good = { ...emptyAddress(), line1: "100 Queen's Park", line2: "Unit 4", city: "Toronto", postal: "m5s1a1", notes: "Buzz 104" };

describe("delivery address form (05 §3.2)", () => {
  it("normalizes postal codes and builds the API body", () => {
    expect(normalizePostal(" m5s-1a1 ")).toBe("M5S 1A1");
    expect(normalizePostal("D5S 1A1")).toBeNull(); // D is never a first letter
    const r = validateAddress(good);
    expect(r).toEqual({ ok: true, body: {
      line1: "100 Queen's Park", line2: "Unit 4", city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: "Buzz 104", leave_at_door: false, save: false,
    } });
  });

  it("asks for a civic number, a city, and a postal code in the chosen province", () => {
    expect(validateAddress({ ...good, line1: "Queen's Park" })).toMatchObject({ ok: false, errors: { line1: "line1" } });
    expect(validateAddress({ ...good, city: " " })).toMatchObject({ ok: false, errors: { city: "city" } });
    expect(validateAddress({ ...good, province: "BC" })).toMatchObject({ ok: false, errors: { postal: "postalProvince" } });
    expect(validateAddress({ ...good, postal: "12345" })).toMatchObject({ ok: false, errors: { postal: "postal" } });
  });

  it("empty optional fields become null", () => {
    expect(validateAddress({ ...good, line2: " ", notes: "" })).toMatchObject({ ok: true, body: { line2: null, notes: null } });
  });
});
