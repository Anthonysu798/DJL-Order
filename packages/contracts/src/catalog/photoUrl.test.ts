// AGENTS §5 untrusted input: a photo address is data. Only https on our own photo hosts gets through.
import { describe, expect, it } from "vitest";
import { PublicMenuResponse, menuImagePath, photoHostsFrom, publicPhotoUrl } from "./index.ts";
import { SearchResult } from "../search/index.ts";

const HOSTS = ["img.example.ca"];

describe("photoHostsFrom", () => {
  it("reads exact host names from a comma separated list", () => {
    expect(photoHostsFrom(" img.example.ca , IMG.Staging.Example.ca,img.example.ca ")).toEqual(["img.example.ca", "img.staging.example.ca"]);
  });

  it("is empty when nothing is set", () => {
    expect(photoHostsFrom(undefined)).toEqual([]);
    expect(photoHostsFrom(null)).toEqual([]);
    expect(photoHostsFrom("")).toEqual([]);
  });

  it("drops wildcards, ports, addresses with a scheme or path, IP addresses and localhost", () => {
    expect(photoHostsFrom("*.example.ca,**.example.ca,img.example.ca:8443,https://img.example.ca,img.example.ca/x,127.0.0.1,localhost,[::1],-a.example.ca,a..example.ca")).toEqual([]);
  });
});

describe("publicPhotoUrl", () => {
  it("passes an https address on an allowed host", () => {
    expect(publicPhotoUrl("https://img.example.ca/stores/ab12/cover.jpg", HOSTS)).toBe("https://img.example.ca/stores/ab12/cover.jpg");
    expect(publicPhotoUrl("https://IMG.Example.ca/a%20b.webp", HOSTS)).toBe("https://img.example.ca/a%20b.webp");
    expect(publicPhotoUrl("https://img.example.ca", HOSTS)).toBe("https://img.example.ca/");
  });

  it("is null for nothing, and for every address when no host is allowed", () => {
    for (const none of [null, undefined, "", "   "]) expect(publicPhotoUrl(none, HOSTS)).toBeNull();
    expect(publicPhotoUrl("https://img.example.ca/a.jpg", [])).toBeNull();
  });

  it("CAT-016: passes a dish photo uploaded to us, with or without photo hosts, and nothing that only looks like one", () => {
    const own = menuImagePath("a".repeat(64));
    expect(publicPhotoUrl(own, [])).toBe(own);
    expect(publicPhotoUrl(own, HOSTS)).toBe(own);
    for (const bad of [
      `${own}?w=1`, `${own}#x`, `${own}/..`, `/${own}`, `//evil.example${own}`, `https://evil.example${own}`, own.toUpperCase(), ` ${own}`, `${own}\n`,
      "/v1/menu-images/../me.jpg", menuImagePath("a".repeat(63)), `/v1/merchant/stores/x/menu/images/${"a".repeat(64)}.jpg`,
    ]) expect(publicPhotoUrl(bad, HOSTS), bad).toBeNull();
  });

  it("is null for another host, however it is dressed up", () => {
    for (const bad of [
      "https://evil.example/a.jpg", "https://img.example.ca.evil.example/a.jpg", "https://evilimg.example.ca/a.jpg",
      "https://sub.img.example.ca/a.jpg", "https://img.example.ca@evil.example/a.jpg", "https://evil.example/https://img.example.ca/a.jpg",
      "https://evil.example\\@img.example.ca/a.jpg", "https://evil.example#@img.example.ca/a.jpg", "https://img.example.ca./a.jpg",
    ]) expect(publicPhotoUrl(bad, HOSTS), bad).toBeNull();
  });

  it("is null for anything but plain https: other schemes, a user, a port, a query, a fragment, odd characters", () => {
    for (const bad of [
      "http://img.example.ca/a.jpg", "//img.example.ca/a.jpg", "/shop/a.jpg", "img.example.ca/a.jpg", "javascript:alert(1)",
      "data:image/png;base64,AAAA", "blob:https://img.example.ca/1", "HTTPS://img.example.ca/a.jpg", " https://img.example.ca/a.jpg",
      "https://user:pw@img.example.ca/a.jpg", "https://img.example.ca:8443/a.jpg", "https://img.example.ca/a.jpg?w=1", "https://img.example.ca/a.jpg#x",
      "https://img.example.ca/a b.jpg", "https://img.example.ca/a\\b.jpg", "https://img.example.ca/a\n.jpg", "https://img.example.ca/a\u200b.jpg",
      "https://img.example.ca/<svg>", `https://img.example.ca/${"a".repeat(2_048)}`,
    ]) expect(publicPhotoUrl(bad, HOSTS), bad).toBeNull();
  });

  it("is null for a value that is not text", () => {
    expect(publicPhotoUrl(42 as unknown as string, HOSTS)).toBeNull();
    expect(publicPhotoUrl({ toString: () => "https://img.example.ca/a.jpg" } as unknown as string, HOSTS)).toBeNull();
  });
});

describe("photo fields on the wire", () => {
  const result = {
    store_id: "00000000-0000-7000-8000-000000000101", slug: "boba-lab", name: "Boba Lab", cuisines: [], city: "Toronto", distance_km: 1.2,
    open_now: true, pickup: { available: true }, delivery: { available: false }, service_fee_cents: 0, badges: [],
  };

  it("a search result may carry them, as an address or null, or leave them out", () => {
    expect(SearchResult.safeParse(result).success).toBe(true);
    expect(SearchResult.safeParse({ ...result, cover_image_url: null, logo_url: "https://img.example.ca/l.png" }).success).toBe(true);
    expect(SearchResult.safeParse({ ...result, cover_image_url: 1 }).success).toBe(false);
  });

  it("the public menu's store may carry them too", () => {
    const store = PublicMenuResponse.shape.store;
    expect(store.shape.cover_image_url.safeParse(undefined).success).toBe(true);
    expect(store.shape.logo_url.safeParse(null).success).toBe(true);
    expect(store.shape.logo_url.safeParse("x".repeat(2_049)).success).toBe(false);
  });
});
