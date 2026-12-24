import { describe, expect, it } from "vitest";
import { failure, fakeProvider, json } from "../courierFixtures.test-support.ts";
import { createUberTokenCache } from "./uberToken.ts";

const DAY = 86_400_000;
const keys = { clientId: "client-1", clientSecret: "uber-secret-1" };

function setup(status: () => number = () => 200) {
  let at = Date.parse("2027-01-15T17:00:00Z");
  let n = 0;
  const provider = fakeProvider(() => (status() === 200 ? json(200, { access_token: `tok-${++n}`, expires_in: 2_592_000 }) : json(status(), { error: "invalid_client" })));
  return { cache: createUberTokenCache(provider.fetch, () => new Date(at)), sent: provider.sent, pass: (ms: number) => { at += ms; } };
}

describe("Uber token cache", () => {
  it("asks once for many calls at the same time, then keeps the token", async () => {
    const { cache, sent } = setup();
    expect(await Promise.all([cache.get(keys), cache.get(keys), cache.get(keys)])).toEqual(["tok-1", "tok-1", "tok-1"]);
    expect(await cache.get(keys)).toBe("tok-1");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url.href).toBe("https://auth.uber.com/oauth/v2/token"); // keys in the body, never in the address
    expect(new URLSearchParams(sent[0]?.body).get("scope")).toBe("eats.deliveries");
  });

  it("the right client id with a wrong secret does not get the cached token", async () => {
    const { cache, sent } = setup();
    await cache.get(keys);
    await cache.get({ ...keys, clientSecret: "guess" });
    expect(sent).toHaveLength(2);
  });

  it("refreshes a day early; if that fails the old token is used until it ends", async () => {
    let status = 200;
    const { cache, sent, pass } = setup(() => status);
    await cache.get(keys);
    pass(29.5 * DAY);
    status = 500;
    expect(await cache.get(keys)).toBe("tok-1");
    expect(await cache.get(keys)).toBe("tok-1");
    expect(sent).toHaveLength(2); // and it does not ask on every call
    pass(60_000);
    status = 200;
    expect(await cache.get(keys)).toBe("tok-2");
    pass(31 * DAY);
    status = 401;
    expect(await failure(cache.get(keys))).toMatchObject({ kind: "REJECTED", providerCode: "invalid_client" });
  });

  it("asks again after Uber refused the token", async () => {
    const { cache } = setup();
    cache.forget(keys, await cache.get(keys));
    expect(await cache.get(keys)).toBe("tok-2");
    cache.forget(keys, "tok-1"); // late news about an old token
    expect(await cache.get(keys)).toBe("tok-2");
  });
});
