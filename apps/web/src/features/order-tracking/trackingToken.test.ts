import { describe, expect, it } from "vitest";
import { forgetTrackingToken, takeTrackingToken, tokenFromHash, type TokenEnv } from "./trackingToken.ts";

const ORDER = "0192f0aa-1111-7000-8000-000000000001";
const TOKEN = `${"a".repeat(32)}.${"B_-".repeat(14)}x`; // the server's shape: 32 hex + "." + 43 base64url

function fakeEnv(hash: string, stored: Record<string, string> = {}) {
  const store = new Map(Object.entries(stored));
  const replaced: string[] = [];
  const env: TokenEnv = {
    location: { hash, pathname: `/o/${ORDER}`, search: "" },
    history: { state: { next: "router" }, replaceState: (_d, _u, url) => { replaced.push(url); } },
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } },
  };
  return { env, store, replaced };
}

describe("tokenFromHash", () => {
  it("reads t from the fragment, alone or among other params", () => {
    expect(tokenFromHash(`#t=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`#x=1&t=${encodeURIComponent(TOKEN)}`)).toBe(TOKEN);
  });
  it("rejects missing, empty, short or odd-alphabet values", () => {
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#t=")).toBeNull();
    expect(tokenFromHash("#t=short")).toBeNull();
    expect(tokenFromHash(`#t=${"a".repeat(20)}<script>`)).toBeNull();
    expect(tokenFromHash(`?t=${TOKEN}`)).toBeNull();
  });
});

describe("takeTrackingToken", () => {
  it("saves the fragment token per order and strips the fragment, keeping the router's history state", () => {
    const { env, store, replaced } = fakeEnv(`#t=${TOKEN}`);
    expect(takeTrackingToken(env, ORDER)).toBe(TOKEN);
    expect(store.get(`maple.track.${ORDER}`)).toBe(TOKEN);
    expect(replaced).toEqual([`/o/${ORDER}`]);
    expect(replaced.join()).not.toContain("#");
  });
  it("falls back to sessionStorage after a reload (no fragment, nothing replaced)", () => {
    const { env, replaced } = fakeEnv("", { [`maple.track.${ORDER}`]: TOKEN });
    expect(takeTrackingToken(env, ORDER)).toBe(TOKEN);
    expect(replaced).toEqual([]);
  });
  it("returns null without a token, and never reads another order's token", () => {
    expect(takeTrackingToken(fakeEnv("").env, ORDER)).toBeNull();
    expect(takeTrackingToken(fakeEnv("", { "maple.track.other": TOKEN }).env, ORDER)).toBeNull();
  });
  it("strips a malformed t= fragment too, and does not store it", () => {
    const { env, store, replaced } = fakeEnv("#t=nope");
    expect(takeTrackingToken(env, ORDER)).toBeNull();
    expect(replaced).toHaveLength(1);
    expect(store.size).toBe(0);
  });
  it("leaves unrelated fragments alone", () => {
    const { env, replaced } = fakeEnv("#main");
    expect(takeTrackingToken(env, ORDER)).toBeNull();
    expect(replaced).toEqual([]);
  });
  it("works when storage is disabled (this load only)", () => {
    const { env } = fakeEnv(`#t=${TOKEN}`);
    const throwing: TokenEnv = { ...env, storage: { getItem: () => { throw new Error("off"); }, setItem: () => { throw new Error("off"); }, removeItem: () => undefined } };
    expect(takeTrackingToken(throwing, ORDER)).toBe(TOKEN);
    expect(takeTrackingToken({ ...env, storage: null }, ORDER)).toBe(TOKEN);
  });
  it("forgetTrackingToken drops a dead token", () => {
    const { env, store } = fakeEnv("", { [`maple.track.${ORDER}`]: TOKEN });
    forgetTrackingToken(env, ORDER);
    expect(store.size).toBe(0);
  });
});
