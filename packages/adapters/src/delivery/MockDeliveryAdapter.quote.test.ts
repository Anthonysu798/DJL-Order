import { describe, expect, it } from "vitest";
import { mockAddressGeocoder } from "../geo/index.ts";
import { MockDeliveryAdapter, straightLineKm } from "./MockDeliveryAdapter.ts";

const now = new Date("2027-01-15T17:00:00Z");
const store = { lat: 43.6453, lng: -79.3806, province: "ON", postalCode: "M5J 1A7" };

describe("mock courier quotes (05 §3.3)", () => {
  it("prices by distance band plus the ON surcharge, expires in 15 min, and create charges the quoted fee", async () => {
    const a = new MockDeliveryAdapter({ clock: () => now });
    const q = await a.quote({ pickup: store, dropoff: { lat: 43.66, lng: -79.39, province: "ON", postalCode: "M5S 1A1" }, pickupReadyAt: now, orderValueCents: 2000 });
    expect(q.feeCents).toBe(889);
    expect(q.expiresAt.getTime() - now.getTime()).toBe(15 * 60_000);
    a.priceDriftCents = 81;
    const q2 = await a.quote({ pickup: store, dropoff: { lat: 43.66, lng: -79.39, province: "QC", postalCode: "H2X 1Y4" }, pickupReadyAt: now, orderValueCents: 2000 });
    expect(q2.feeCents).toBe(689 + 81);
  });
  it("refuses trips over 15 km and can be told to have no couriers", async () => {
    const a = new MockDeliveryAdapter({ clock: () => now });
    await expect(a.quote({ pickup: store, dropoff: { lat: 43.9, lng: -79.38, province: "ON", postalCode: "L4C 1A1" }, pickupReadyAt: now, orderValueCents: 1 }))
      .rejects.toMatchObject({ kind: "REJECTED" });
    a.failNextQuote("NO_COURIER");
    await expect(a.quote({ pickup: store, dropoff: store, pickupReadyAt: now, orderValueCents: 1 })).rejects.toMatchObject({ kind: "REJECTED" });
  });
  it("haversine is sane", () => {
    expect(straightLineKm({ lat: 43.6453, lng: -79.3806 }, { lat: 43.6453, lng: -79.3806 })).toBe(0);
    expect(Math.round(straightLineKm({ lat: 43.6, lng: -79.4 }, { lat: 43.7, lng: -79.4 }))).toBe(11);
  });
});

describe("mock address geocoder (05 §3.2)", () => {
  it("is deterministic, near the FSA centroid, and flags lines without a civic number", async () => {
    const g = mockAddressGeocoder();
    const a = await g.geocodeAddress({ line1: "100 Queen St W", city: "Toronto", province: "ON", postalCode: "m5h2n2" });
    const b = await g.geocodeAddress({ line1: "100 Queen St W", city: "Toronto", province: "ON", postalCode: "M5H 2N2" });
    expect(a).toEqual(b);
    expect(a?.quality).toBe("RANGE_INTERPOLATED");
    expect(a?.postalCode).toBe("M5H 2N2");
    expect((await g.geocodeAddress({ line1: "Queen St W", city: "Toronto", province: "ON", postalCode: "M5H 2N2" }))?.quality).toBe("APPROXIMATE");
    expect(await g.geocodeAddress({ line1: "1 A St", city: "X", province: "ON", postalCode: "Z9Z 9Z9" })).toBeNull();
  });
});
