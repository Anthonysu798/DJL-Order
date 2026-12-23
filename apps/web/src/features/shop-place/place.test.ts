import { describe, expect, it } from "vitest";
import { parsePlace, placeFromPosition } from "./place.ts";

describe("place", () => {
  it("reads postal codes in any spelling", () => {
    for (const typed of ["m5v2t6", " M5V 2T6 ", "m5v-2t6"]) expect(parsePlace(typed)).toEqual({ location: { postal_code: "M5V 2T6" }, label: "M5V 2T6" });
    expect(parsePlace("m5v")).toEqual({ location: { postal_code: "M5V" }, label: "M5V" });
  });
  it("treats anything else with letters as a place name", () => {
    expect(parsePlace("Kensington  Market")).toEqual({ location: { text: "Kensington Market" }, label: "Kensington Market" });
    expect(parsePlace("Montréal")?.location).toEqual({ text: "Montréal" });
    for (const typed of ["", " ", "1", "12345", "x".repeat(121)]) expect(parsePlace(typed), typed).toBeNull();
  });
  it("never keeps more than two decimals of a position, and only inside Canada", () => {
    expect(placeFromPosition(43.645123, -79.394987)).toEqual({ location: { lat: 43.65, lng: -79.39 }, label: null });
    expect(placeFromPosition(40.71, -74.0)).toBeNull();
  });
});
