import { describe, expect, it } from "vitest";
import { mockGeocoder } from "./mockGeocoder.ts";

describe("mock geocoder", () => {
  const g = mockGeocoder();
  it("resolves postal codes to their FSA centroid", async () => {
    expect(await g.resolve({ postalCode: "m5v 2t6" })).toMatchObject({ postalPrefix: "M5V", approximate: true, lat: 43.64 });
  });
  it("resolves place names with accents and a province suffix", async () => {
    expect(await g.resolve({ text: "Montréal, QC" })).toMatchObject({ label: "Montréal" });
  });
  it("returns null for street addresses and unknown places", async () => {
    expect(await g.resolve({ text: "350 Spadina Ave" })).toBeNull();
    expect(await g.resolve({ postalCode: "X0A 0H0" })).toBeNull();
  });
  it("labels a coarse point with the nearest area, or nothing when far away", async () => {
    expect(await g.nearestArea({ lat: 43.65, lng: -79.4 })).toMatchObject({ postalPrefix: "M5T" });
    expect(await g.nearestArea({ lat: 60, lng: -100 })).toBeNull();
  });
});
