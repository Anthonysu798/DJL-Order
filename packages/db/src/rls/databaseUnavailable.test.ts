import { describe, expect, it } from "vitest";
import { databaseUnavailable } from "./databaseUnavailable.ts";

const failed = (code: string) => Object.assign(new Error("x"), { code });

describe("EC-223: database out of reach", () => {
  it("connection loss, failover and a full server are worth a retry", () => {
    for (const code of ["ECONNREFUSED", "ECONNRESET", "08006", "57P01", "57P03", "53300"]) expect(databaseUnavailable(failed(code)), code).toBe(true);
    expect(databaseUnavailable(new Error("timeout exceeded when trying to connect"))).toBe(true);
  });
  it("constraint, permission and programming errors are not", () => {
    for (const code of ["23505", "42501", "42P01", "40001"]) expect(databaseUnavailable(failed(code)), code).toBe(false);
    expect(databaseUnavailable(new Error("boom"))).toBe(false);
    expect(databaseUnavailable("ECONNREFUSED")).toBe(false);
  });
});
