import { describe, expect, it } from "vitest";
import { forgetDriverToken, takeDriverToken, type LinkEnv } from "./driverLink.ts";
import { mapLink } from "./mapLink.ts";

const A = "a".repeat(43);
const B = "b".repeat(43);
function env(hash: string, store = new Map<string, string>()): LinkEnv & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls, location: { hash, pathname: "/d", search: "" }, history: { state: null, replaceState: (_d, _u, url) => { urls.push(url); } },
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } },
  };
}

describe("the driver's link (DLV-016)", () => {
  it("is read once, leaves the address bar, and survives a reload in the same tab", () => {
    const store = new Map<string, string>();
    const first = env(`#t=${A}`, store);
    expect(takeDriverToken(first)).toBe(A);
    expect(first.urls).toEqual(["/d"]);
    expect(takeDriverToken(env("", store))).toBe(A);
    expect(takeDriverToken(env(`#t=${B}`, store))).toBe(B); // the next delivery replaces it
    forgetDriverToken(env("", store));
    expect(takeDriverToken(env("", store))).toBeNull();
  });
  it("a broken link is stripped and never falls back to an older delivery", () => {
    const store = new Map([["maple.drive", A]]);
    const broken = env("#t=nope", store);
    expect(takeDriverToken(broken)).toBeNull();
    expect(broken.urls).toEqual(["/d"]);
  });
  it("works for one load when storage is off", () => {
    expect(takeDriverToken({ ...env(`#t=${A}`), storage: null })).toBe(A);
    const throwing = { getItem: () => null, setItem: () => { throw new Error("off"); }, removeItem: () => undefined };
    expect(takeDriverToken({ ...env(`#t=${A}`), storage: throwing })).toBe(A);
  });
});

describe("the map link", () => {
  it("carries the street address and nothing else about the customer", () => {
    const url = new URL(mapLink({ line1: "100 Queen's Park", city: "Toronto", province: "ON", postal_code: "M5S 1A1", ...{ line2: "Unit 4", notes: "Buzz 104", phone_e164: "+14165550199" } }));
    expect(url.origin).toBe("https://www.google.com");
    expect(url.searchParams.get("destination")).toBe("100 Queen's Park, Toronto, ON M5S 1A1, Canada");
    expect(url.toString()).not.toMatch(/Unit|Buzz|5550199/);
  });
});
