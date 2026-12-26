// Red team, track F (specs/14 RT-071, RT-210): the keys of a restaurant's till and courier accounts, in every place a log line
// can carry them. All values are made up here from joined parts. A test that fails is a finding and stays failing.
// Already covered in redact.test.ts and not repeated: phone, email, address, bearer tokens, JWTs, Stripe keys, checkout keys.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { memoryLogger } from "./index.ts";

/** Random-looking, always the same, and nobody's: letters and digits as the providers use them. */
const chars = (label: string, n: number): string => createHash("sha512").update(`synthetic ${label}`).digest("base64url").replace(/[-_]/g, "x").slice(0, n);
const SECRETS: Readonly<Record<string, string>> = {
  "Square access token": ["EAAA", chars("access", 60)].join(""),
  "Square refresh token": ["EQAA", chars("refresh", 60)].join(""),
  "Square application secret": [["sq0", "csp"].join(""), chars("app", 43)].join("-"),
  "Square authorization code": [["sq0", "cgp"].join(""), chars("code", 22)].join("-"),
  "DoorDash signing secret": chars("doordash", 43),
  "DoorDash signing secret in plain base64": `${chars("dd64", 20)}+${chars("dd64b", 11)}/${chars("dd64c", 10)}=`,
  "Stripe client secret": ["pi", "3Nabcdefghijklmnop12", "secret", chars("cs", 24)].join("_"),
  "Uber client secret": [chars("uber", 20), chars("uber2", 19)].join("_"),
  "Deliverect connection code": ["DJL", "7KQ2", "MW9T", "B4XR", "HN6C"].join("-"),
};
const NAMES = Object.keys(SECRETS);
const secretOf = (name: string): string => SECRETS[name] ?? "";

/** What one line of the log would say. */
function line(write: (log: ReturnType<typeof memoryLogger>) => void): string {
  const log = memoryLogger();
  write(log);
  expect(log.lines).toHaveLength(1);
  return JSON.stringify(log.lines);
}

describe("RT-071: keys of a till or courier account never reach a log line", () => {
  it("RT-071: the ground: the values look real, the logger writes, and a key with a pattern is redacted", () => {
    expect(new Set(NAMES.map(secretOf)).size).toBe(9);
    for (const n of NAMES) expect(secretOf(n).length).toBeGreaterThanOrEqual(23);
    const known = ["rk", "test", "x".repeat(24)].join("_");
    const out = line((l) => l.warn(`refused ${known}`, { detail: known, kept: "pos.sync_failed" }));
    expect(out).not.toContain(known);
    expect(out).toContain("pos.sync_failed");
  });

  it.each(NAMES)("RT-071: a %s in an error text is redacted", (name) => {
    const s = secretOf(name);
    expect(line((l) => l.error("outbox.handler_threw", { err: new Error(`the provider refused ${s}`, { cause: new Error(`token=${s}`) }) }))).not.toContain(s);
  });

  it.each(NAMES)("RT-071: a %s in the message itself is redacted", (name) => {
    const s = secretOf(name);
    expect(line((l) => l.warn(`connect failed for ${s}, try again`))).not.toContain(s);
  });

  it.each(NAMES)("RT-071: a %s under a neutral field name is redacted", (name) => {
    const s = secretOf(name);
    expect(line((l) => l.info("provider.answer", { detail: s, codes: [s], body: JSON.stringify({ value: s }) }))).not.toContain(s);
  });

  it.each(NAMES)("RT-071: a %s in an address is redacted", (name) => {
    const s = secretOf(name);
    expect(line((l) => l.info("request", { route: `/m/settings/square?code=${s}&state=1` }))).not.toContain(s);
  });

  it("RT-071: a key bound to every line of a child logger is redacted", () => {
    const s = secretOf("Square access token");
    expect(line((l) => l.child({ connection: s }).info("pos.menu_synced"))).not.toContain(s);
  });

  // The names our own code gives these values: request bodies of Settings → Couriers and Square, and the sealed credentials.
  it.each([
    "access_token", "refresh_token", "accessToken", "refreshToken", "client_secret", "clientSecret", "webhookSecret",
    "signing_secret", "signingSecret", "signing_key", "application_secret", "applicationSecret", "code_verifier", "webhookSignatureKey",
  ])("RT-071: whatever is under the field name %s is dropped", (key) => {
    const value = "short-value-1";
    expect(line((l) => l.info("courier.connect", { body: { [key]: value } }))).not.toContain(value);
  });

  it("RT-071: what we need to find a fault stays readable: ids, effect keys, codes and amounts", () => {
    const id = "0194f0c2-7d3e-7a10-9c11-0a1b2c3d4e5f";
    const out = line((l) => l.info("pos.submit_failed", { connection_id: id, effect: `pos:${id}`, delivery: `mpl-${id}-1`, codes: "INVALID_REQUEST_ERROR,IDEMPOTENCY_KEY_REUSED", short_code: "K7P-2QX", amount: 5723, location: undefined, why: "STORE_ALREADY_LINKED" }));
    for (const part of [`"${id}"`, `pos:${id}`, `mpl-${id}-1`, "INVALID_REQUEST_ERROR,IDEMPOTENCY_KEY_REUSED", "K7P-2QX", "5723", "STORE_ALREADY_LINKED"]) expect(out).toContain(part);
  });
});
