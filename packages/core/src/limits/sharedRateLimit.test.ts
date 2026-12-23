import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { FAIL_CLOSED_RETRY_S, hitSharedLimit } from "./sharedRateLimit.ts";

const limit = { name: "quote", max: 20, windowMs: 60_000 };

describe("hitSharedLimit (06 §10, 0019)", () => {
  it("passes the key, bounds and clock to rate_limit_hit and returns its answer", async () => {
    const query = vi.fn(async () => ({ rows: [{ retry: 12 }] }));
    expect(await hitSharedLimit({ pool: { query } as unknown as Pool }, limit, "cart:crt_1")).toBe(12);
    expect(query).toHaveBeenCalledWith("SELECT rate_limit_hit($1, $2, $3) AS retry", ["quote:cart:crt_1", 20, 60_000]);
  });
  it("fails closed with a short wait when the counter cannot be read", async () => {
    const onError = vi.fn();
    const pool = { query: vi.fn(async () => { throw new Error("connection refused"); }) } as unknown as Pool;
    expect(await hitSharedLimit({ pool, onError }, limit, "ip:x")).toBe(FAIL_CLOSED_RETRY_S);
    expect(onError).toHaveBeenCalledOnce();
  });
});
