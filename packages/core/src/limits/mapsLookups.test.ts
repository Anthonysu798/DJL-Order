import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { mapsLookupAllowed } from "./mapsLookups.ts";

const counting = (over: string | null) => {
  const query = vi.fn(async (_sql: string, [key]: readonly unknown[]) => ({ rows: [{ retry: key === over ? 9 : null }] }));
  return { pool: { query } as unknown as Pool, keys: () => query.mock.calls.map(([, [key]]) => key) };
};

describe("paid address lookups", () => {
  it("count per minute and per day, search apart from street addresses", async () => {
    const c = counting("maps.day:search");
    expect(await mapsLookupAllowed(c.pool, "search")).toBe(false);
    expect(await mapsLookupAllowed(c.pool, "address")).toBe(true); // used-up search never stops a delivery
    expect(c.keys()).toEqual(["maps.minute:search", "maps.day:search", "maps.minute:address", "maps.day:address"]);
  });
  it("one refused by the minute cap doesn't use up the day", async () => {
    const c = counting("maps.minute:search");
    expect(await mapsLookupAllowed(c.pool, "search")).toBe(false);
    expect(c.keys()).toEqual(["maps.minute:search"]);
  });
});
