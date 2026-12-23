import { describe, expect, it, vi } from "vitest";
import { googleGeocoder } from "./googleGeocoder.ts";

const result = (over: Record<string, unknown> = {}) => ({
  location: { latitude: 43.644812, longitude: -79.396531 }, granularity: "ROOFTOP", types: ["street_address"],
  postalAddress: { regionCode: "CA", postalCode: "M5V 2B5" },
  addressComponents: [{ longText: "350", types: ["street_number"] }, { longText: "King Street West", types: ["route"] }], ...over,
});
const answering = (...results: unknown[]) => vi.fn<typeof fetch>(async () => Response.json({ results }));
const asked = (f: ReturnType<typeof answering>, n = 0) => new URL(String(f.mock.calls[n]?.[0]));
const make = (f: ReturnType<typeof answering>, extra = {}) => googleGeocoder({ apiKey: "test-key", ...extra }, f as unknown as typeof fetch);
const typed = { line1: "350 King St W", city: "Toronto", province: "ON", postalCode: "M5V 2B5" };

describe("Google geocoder: a street address", () => {
  it("sends a structured Canadian address with the key in a header, not in the URL", async () => {
    const f = answering(result());
    expect(await make(f).geocodeAddress(typed)).toEqual({ lat: 43.644812, lng: -79.396531, quality: "ROOFTOP", postalCode: "M5V 2B5" });
    const url = asked(f);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      "address.addressLines": "350 King St W", "address.locality": "Toronto", "address.administrativeArea": "ON", "address.postalCode": "M5V 2B5", "address.regionCode": "CA",
    });
    expect(url.href).not.toContain("test-key");
    expect(new Headers(f.mock.calls[0]?.[1]?.headers).get("X-Goog-Api-Key")).toBe("test-key");
  });
  it("is not precise when Google answers with another number or no number (EC-130)", async () => {
    const other = result({ addressComponents: [{ longText: "352", types: ["street_number"] }] });
    expect((await make(answering(other)).geocodeAddress(typed))?.quality).toBe("APPROXIMATE");
    expect((await make(answering(result({ addressComponents: [] }))).geocodeAddress(typed))?.quality).toBe("APPROXIMATE");
  });
  it("accepts a unit in front of the number", async () => {
    expect((await make(answering(result())).geocodeAddress({ ...typed, line1: "12-350 King St W" }))?.quality).toBe("ROOFTOP");
  });
  it("ignores places outside Canada", async () => {
    expect(await make(answering(result({ postalAddress: { regionCode: "US", postalCode: "14301" } }))).geocodeAddress(typed)).toBeNull();
  });
  it("says the lookup is unavailable, without the address, when Google fails", async () => {
    const onFailure = vi.fn();
    const f = vi.fn(async () => new Response("350 King St W is bad", { status: 400 }));
    const error = await googleGeocoder({ apiKey: "k", onFailure }, f as unknown as typeof fetch).geocodeAddress(typed).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(String(error)).not.toContain("King");
    expect(onFailure).toHaveBeenCalledWith("http_400");
  });
});

describe("Google geocoder: an area for search", () => {
  const area = result({ types: ["postal_code"], addressComponents: [] });
  it("answers coarsely, labelled with the postal prefix, and asks only once a day", async () => {
    const f = answering(area);
    let at = 0;
    const g = googleGeocoder({ apiKey: "k" }, f as unknown as typeof fetch, () => at);
    expect(await g.resolve({ postalCode: "m5v2b5" })).toEqual({ lat: 43.64, lng: -79.4, label: "M5V", postalPrefix: "M5V", approximate: true });
    await g.resolve({ postalCode: "M5V 2B5" });
    expect(f).toHaveBeenCalledTimes(1);
    at = 25 * 3_600_000;
    await g.resolve({ postalCode: "M5V 2B5" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("labels a named place with the person's own words", async () => {
    const f = answering(result({ types: ["locality", "political"], addressComponents: [] }));
    expect(await make(f).resolve({ text: "  Halifax,  NS " })).toMatchObject({ label: "Halifax, NS", postalPrefix: "", approximate: true });
  });
  it("never sends a street address, and never answers with one", async () => {
    const f = answering(result());
    expect(await make(f).resolve({ text: "350 Spadina Ave" })).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(await make(f).resolve({ text: "King Street West" })).toBeNull();
  });
  it("falls back to our own table when Google is down or the cap is reached", async () => {
    const down = vi.fn(async () => { throw new Error("offline"); });
    const g = googleGeocoder({ apiKey: "k" }, down as unknown as typeof fetch);
    expect(await g.resolve({ postalCode: "M5V 2T6" })).toMatchObject({ postalPrefix: "M5V" });
    await expect(g.resolve({ postalCode: "B3H 1A1" })).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    const f = answering(area);
    expect(await make(f, { allow: async () => false }).resolve({ postalCode: "M5V 2T6" })).toMatchObject({ postalPrefix: "M5V" });
    expect(f).not.toHaveBeenCalled();
  });
  it("names the area near a coarse point without asking Google", async () => {
    const f = answering(area);
    expect(await make(f).nearestArea({ lat: 43.65, lng: -79.4 })).toMatchObject({ postalPrefix: "M5T" });
    expect(f).not.toHaveBeenCalled();
  });
});
