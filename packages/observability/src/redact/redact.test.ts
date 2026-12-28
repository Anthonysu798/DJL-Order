// Done-when of W0.6: phone, email and address never reach a log line.
import { describe, expect, it } from "vitest";
import { redact, REDACTED, scrubString } from "./redact.ts";

// Built at runtime so secret scanners do not flag a fake key in source.
const FAKE_KEY = ["sk", "test", "x".repeat(24)].join("_");

const PHONES = ["+1 416 555 0123", "(416) 555-0123", "416.555.0123", "4165550123", "+14165550123"];

describe("redact: values", () => {
  it.each(PHONES)("scrubs phone %s", (p) => expect(scrubString(`call ${p} now`)).toBe("call [PHONE] now"));

  it("scrubs emails, street addresses and the precise part of postal codes", () => {
    expect(scrubString("from jane.doe+x@example.co to ops")).toBe("from [EMAIL] to ops");
    expect(scrubString("deliver to 123 Queen St W unit 4")).toContain("[ADDRESS]");
    expect(scrubString("deliver to 123 Queen St W unit 4")).not.toContain("123 Queen");
    expect(scrubString("near M5V 2T6 and m4c1a1")).toBe("near M5V *** and M4C ***");
  });

  it("scrubs secrets: bearer tokens, JWTs, provider keys, checkout fragment keys", () => {
    const s = scrubString(`Bearer abcdefghijkl eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl ${FAKE_KEY} whsec_abcdefgh12 /c/chk_1#k=AbC-123_x`);
    expect(s).not.toMatch(/abcdefghijkl|eyJhbGciOi|sk_test_|whsec_ab|AbC-123/);
  });

  it("does not eat longer digit runs such as epoch milliseconds", () => {
    expect(scrubString("at 1766340000123 ms")).toBe("at 1766340000123 ms");
  });

  it("leaves ids, amounts and order codes alone", () => {
    expect(scrubString("order ord_01J9 K7P-2QX total 5723 cents store str_9")).toBe("order ord_01J9 K7P-2QX total 5723 cents store str_9");
  });
});

describe("redact: structures", () => {
  it("drops sensitive keys at any depth, whatever their casing", () => {
    const out = redact({
      order: { id: "ord_1", customer: { First_Name: "Jane", phone: "+14165550123", Email: "j@x.io" } },
      delivery: { address_line1: "12 King St", dropoff_notes: "buzz 1203", postal_code: "M5V 2T6" },
      headers: { authorization: "Bearer x", cookie: "s=1" },
    });
    expect(out).toEqual({
      order: { id: "ord_1", customer: { First_Name: REDACTED, phone: REDACTED, Email: REDACTED } },
      delivery: { address_line1: REDACTED, dropoff_notes: REDACTED, postal_code: "M5V ***" },
      headers: { authorization: REDACTED, cookie: REDACTED },
    });
  });

  it("handles errors, cycles, bigint, dates, binary and huge inputs without throwing", () => {
    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    const err = new Error("failed for jane@x.io", { cause: { phone: "4165550123" } });
    const out = redact({ cyclic, err, amount: 5723n, at: new Date("2026-12-21T18:00:00Z"), bin: new Uint8Array(4), list: Array.from({ length: 60 }, (_, i) => i) }) as Record<string, unknown>;
    expect((out.cyclic as Record<string, unknown>).self).toBe("[Circular]");
    expect(out.err).toMatchObject({ name: "Error", message: "failed for [EMAIL]", cause: { phone: REDACTED } });
    expect(out.amount).toBe("5723");
    expect(out.at).toBe("2026-12-21T18:00:00.000Z");
    expect(out.bin).toBe("[Binary 4 bytes]");
    expect((out.list as unknown[]).length).toBe(51);
    expect(JSON.stringify(out)).not.toMatch(/jane@x\.io|4165550123/);
  });

  it("keeps database rows out of errors: they would go to the error service with names and notes in them", () => {
    const err = Object.assign(new Error('null value in column "x"'), { code: "23502", table: "orders", column: "x", constraint: "orders_x", detail: "Failing row contains (1, Wei Lin, ring twice)", where: "SQL statement Wei Lin", hint: "Wei Lin", internalQuery: "Wei Lin", parameters: ["Wei Lin"] });
    const out = redact({ err, cause: new Error("outer", { cause: err }) });
    expect(JSON.stringify(out)).not.toMatch(/Wei|ring twice/);
    expect((out as { err: unknown }).err).toMatchObject({ code: "23502", table: "orders", column: "x", constraint: "orders_x" });
  });
});
